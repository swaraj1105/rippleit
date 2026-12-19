"use client";

import { useState, useRef, ChangeEvent, useEffect, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { motion } from "framer-motion";
import { SenderWaiting } from "@/components/SenderWaiting";
import { ReceiverCode } from "@/components/ReceiverCode";
import { ReceiverProgress } from "@/components/ReceiverProgress";
import { StegScreen } from "@/components/StegScreen";
import { ImageScanner } from "@/components/ImageScanner";
import { RippleDialog } from "@/components/RippleDialog";
import { NoticeDialog } from "@/components/NoticeDialog";
import { RippleMark } from "@/components/RippleMark";
import { SenderQueue } from "@/components/SenderQueue";
import Link from "next/link";
import { Html5Qrcode } from "html5-qrcode";
import { createRoom, joinRoom, sendFile, destroyRoom, type ConnectionHealth, type TransferProgress } from "@/lib/webrtcService";
import {
  Radio, Signal, Upload, Image as ImageIcon, Check, Download, AlertTriangle, X, Loader2, Info
} from "lucide-react";

// --- 0. ANIMATION COMPONENTS ---

const CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!@#$%^&*()_+[]{}|;:,.<>?";

// --- ROOM LIFETIME RULES ---
const ACTIVE_ROOM_KEY = "rippleit_active_room";
const rememberRoom = (id: string) => {
  try { sessionStorage.setItem(ACTIVE_ROOM_KEY, id); } catch {}
};
const forgetRoom = () => {
  try { sessionStorage.removeItem(ACTIVE_ROOM_KEY); } catch {}
};

// Message shown when the link to the other device has a problem (null = fine).
const linkWarningFor = (health: ConnectionHealth): string | null => {
  if (health === "connected") return null;
  if (health === "unreachable") return "Couldn't connect to the other device. Their network may be blocking direct connections. Press Close Connection and try again, or switch one device to a different network (for example Wi-Fi).";
  if (health === "interrupted") return "Connection interrupted. Waiting for the other device to come back...";
  return "Connection lost. If the other device doesn't come back soon, this connection will close automatically.";
};

// --- KEEP SCREEN AWAKE WHILE FILES MOVE ---
// A phone that goes to sleep mid-transfer drops the connection, so ask the browser
// to keep the screen on while `active` is true. Browsers without support just skip it.
function useWakeLock(active: boolean) {
  useEffect(() => {
    if (!active) return;
    let lock: any = null;
    let cancelled = false;

    const acquire = async () => {
      try {
        const nav = navigator as any;
        if (!nav.wakeLock || cancelled || document.visibilityState !== "visible") return;
        lock = await nav.wakeLock.request("screen");
        if (cancelled) { lock.release().catch(() => {}); lock = null; }
      } catch {}
    };
    // The lock is released by the browser whenever the page is hidden, so take it again on return.
    const onVisible = () => { if (document.visibilityState === "visible") acquire(); };

    acquire();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVisible);
      if (lock) lock.release().catch(() => {});
    };
  }, [active]);
}

function ScrambleText({ text, className }: { text: string, className?: string }) {
  const [displayText, setDisplayText] = useState("");
  
  useEffect(() => {
    let iteration = 0;
    let interval: NodeJS.Timeout;

    if (text) {
      const step = Math.max(1, text.length / 50); 
      interval = setInterval(() => {
        setDisplayText(
          text
            .split("")
            .map((char, index) => {
              if (index < iteration) return text[index];
              if (char === " ") return " ";
              return CHARS[Math.floor(Math.random() * CHARS.length)];
            })
            .join("")
        );

        if (iteration >= text.length) {
          clearInterval(interval);
          setDisplayText(text);
        }
        iteration += step;
      }, 30);
    } else {
      setDisplayText("");
    }
    return () => clearInterval(interval);
  }, [text]);

  return <span className={className}>{displayText}</span>;
}

// --- 1. MAIN LOGIC COMPONENT ---
function GhostContent() {
  const searchParams = useSearchParams();
  const [activeTab, setActiveTab] = useState<"GHOST_DROP" | "STEGANOGRAPHY">("GHOST_DROP");
  const [transferMode, setTransferMode] = useState<"IDLE" | "SEND" | "RECEIVE">("IDLE");
  // How files travel: straight to the other device (Direct) or kept for a short time for download (Stash)
  const [shareMode, setShareMode] = useState<"DIRECT" | "STASH">("DIRECT");
  const [showAboutModal, setShowAboutModal] = useState(false);

  // --- WEBRTC STATE ---
  const [roomId, setRoomId] = useState("");
  const [status, setStatus] = useState("Initializing...");
  const [isConnected, setIsConnected] = useState(false);
  const [linkWarning, setLinkWarning] = useState<string | null>(null);
  const [receivedFiles, setReceivedFiles] = useState<{name: string, data: string}[]>([]); 

  // --- SENDER STATE ---
  const [fileQueue, setFileQueue] = useState<File[]>([]);
  const [isSending, setIsSending] = useState(false);
  const [sendProgress, setSendProgress] = useState<(TransferProgress & { index: number; count: number }) | null>(null);
  const [receiveProgress, setReceiveProgress] = useState<TransferProgress | null>(null);
  const [showToast, setShowToast] = useState(false);
  const [notice, setNotice] = useState<{ title: string; message: string } | null>(null); // replaces alert()
  const [info, setInfo] = useState<string | null>(null); // short, non-blocking message

  useEffect(() => {
    if (!info) return;
    const t = setTimeout(() => setInfo(null), 5000);
    return () => clearTimeout(t);
  }, [info]);
  const isSelfDisconnecting = useRef(false);

  // --- SCANNER STATE ---
  const [isScanning, setIsScanning] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const qrRef = useRef<HTMLDivElement>(null); 

  // --- UI STATE ---
  const [isCopied, setIsCopied] = useState(false);
  const [isLinkCopied, setIsLinkCopied] = useState(false);
  const [showExitModal, setShowExitModal] = useState(false);
  const [isDecodedCopied, setIsDecodedCopied] = useState(false);

  // --- STEGANOGRAPHY STATE ---
  const [stegMode, setStegMode] = useState<"ENCODE" | "DECODE">("ENCODE");
  const [imageSource, setImageSource] = useState<"UPLOAD" | "GENERATE">("UPLOAD");
  const [secretMessage, setSecretMessage] = useState("");
  const [decodedMessage, setDecodedMessage] = useState("");
  const [selectedImage, setSelectedImage] = useState<string | null>(null);
  const [fileName, setFileName] = useState<string>("");
  const [isProcessing, setIsProcessing] = useState(false);
  const [isImageScanning, setIsImageScanning] = useState(false);
  
  // AI GENERATOR STATE
  const [aiPrompt, setAiPrompt] = useState("");
  const [isGenerating, setIsGenerating] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const CYBER_PROMPTS = [
    "Cyberpunk city street at night, neon rain, blade runner style",
    "Abstract digital data stream, matrix code background, green and black",
    "Futuristic hacker workspace, multiple screens, dark atmosphere",
    "Circuit board patterns, glowing blue energy lines, 8k resolution",
    "Glitch art portrait, anonymous silhouette, digital noise"
  ];

  // Keep the screen on while a file is moving in either direction.
  useWakeLock(isSending || receiveProgress !== null);

  const randomizePrompt = () => {
    const random = CYBER_PROMPTS[Math.floor(Math.random() * CYBER_PROMPTS.length)];
    setAiPrompt(random);
  };

  useEffect(() => {
    const action = searchParams.get("action");
    if (action === "broadcast" && transferMode === "IDLE") {
      setTimeout(() => startBroadcast(), 100);
    }
    // Deep links from the landing page: open the receive screen or the hide-message tab directly.
    if (action === "receive" && transferMode === "IDLE") {
      // A share link (/join/123456) brings the code along so the receiver only has to tap "Pick up files".
      const linked = searchParams.get("code") ?? "";
      setRoomId(/^\d{6}$/.test(linked) ? linked : "");
      setTransferMode("RECEIVE");
      if (linked) window.history.replaceState(null, "", "/dashboard/ghost");
    }
    if (searchParams.get("tab") === "hide") {
      setActiveTab("STEGANOGRAPHY");
    }
  }, [searchParams]);

  useEffect(() => {
    let staleRoom: string | null = null;
    try { staleRoom = sessionStorage.getItem(ACTIVE_ROOM_KEY); } catch {}
    if (staleRoom) {
      forgetRoom();
      destroyRoom(staleRoom);
    }
  }, []);

  const handleDisconnect = async (showModal = false) => {
    isSelfDisconnecting.current = true;
    forgetRoom();

    if (roomId) {
      await destroyRoom(roomId);
      setRoomId("");
    }
    setStatus("Idle");
    setIsConnected(false);
    setLinkWarning(null);
    setReceivedFiles([]); 
    setFileQueue([]);     
    setSendProgress(null);
    setReceiveProgress(null);
    setTransferMode("IDLE");
    if (showModal) setShowExitModal(true);
  };

  useEffect(() => {
    if (transferMode === "SEND" || transferMode === "RECEIVE") {
      window.history.pushState({ ghostMode: true }, "", window.location.href);

      const handlePopState = (event: PopStateEvent) => {
        event.preventDefault(); 
        handleDisconnect(false); 
      };

      window.addEventListener("popstate", handlePopState);

      return () => {
        window.removeEventListener("popstate", handlePopState);
      };
    }
  }, [transferMode]);

  const copyToClipboard = () => {
    if (!roomId) return;
    navigator.clipboard.writeText(roomId);
    setIsCopied(true);
    setTimeout(() => setIsCopied(false), 2000);
  };

  // Share link: opens the Receive screen on the other device with this code filled in.
  const shareLink = async () => {
    if (!roomId) return;
    const url = `${window.location.origin}/join/${roomId}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: "RippleIt", text: "Join me on RippleIt to get my files.", url });
        return;
      }
    } catch (err) {
      if ((err as Error).name === "AbortError") return; // they closed the share sheet
    }
    try {
      await navigator.clipboard.writeText(url);
      setIsLinkCopied(true);
      setTimeout(() => setIsLinkCopied(false), 2000);
    } catch {
      setNotice({ title: "Copy this link", message: url });
    }
  };

  const copyDecodedText = () => {
    if (!decodedMessage) return;
    navigator.clipboard.writeText(decodedMessage);
    setIsDecodedCopied(true);
    setTimeout(() => setIsDecodedCopied(false), 2000);
  };

  const generateAiImage = async () => {
    if (!aiPrompt) return;
    setIsGenerating(true);
    setSelectedImage(null);

    try {
        const response = await fetch("/api/generate-image", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ prompt: aiPrompt }),
        });

        if (!response.ok) throw new Error("AI Services Unavailable");

        const blob = await response.blob();
        await processAndSetImage(blob, `secure_ai_${Date.now()}.png`);

    } catch (err) {
        setInfo("The AI image service could not be reached, so an offline image was made instead.");
        
        const canvas = document.createElement("canvas");
        canvas.width = 800;
        canvas.height = 600;
        const ctx = canvas.getContext("2d");
        
        if (ctx) {
            const imageData = ctx.createImageData(800, 600);
            const data = imageData.data;
            for (let i = 0; i < data.length; i += 4) {
                const val = Math.floor(Math.random() * 255);
                data[i] = val; data[i+1] = val; data[i+2] = val; data[i+3] = 255;
            }
            ctx.putImageData(imageData, 0, 0);
            
            canvas.toBlob((offlineBlob) => {
                if (offlineBlob) {
                    processAndSetImage(offlineBlob, `offline_static_${Date.now()}.png`);
                }
            });
        }
    } finally {
        setIsGenerating(false);
    }
  };

  const processAndSetImage = async (blob: Blob, name: string) => {
      const imgBitmap = await createImageBitmap(blob);
      const canvas = document.createElement('canvas');
      canvas.width = imgBitmap.width;
      canvas.height = imgBitmap.height;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.drawImage(imgBitmap, 0, 0);
      const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const data = imageData.data;

      for (let i = 0; i < data.length; i += 4) {
          data[i] = Math.min(255, Math.max(0, data[i] + (Math.random() - 0.5) * 6));
          data[i+1] = Math.min(255, Math.max(0, data[i+1] + (Math.random() - 0.5) * 6));
          data[i+2] = Math.min(255, Math.max(0, data[i+2] + (Math.random() - 0.5) * 6));
      }

      ctx.putImageData(imageData, 0, 0);
      
      canvas.toBlob((finalBlob) => {
          if (finalBlob) {
              const objectUrl = URL.createObjectURL(finalBlob);
              setSelectedImage(objectUrl);
              setFileName(name);
              setImageSource("UPLOAD");
          }
      }, 'image/png');
  };

  const handleQueueFiles = (e: ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      setFileQueue(prev => [...prev, ...Array.from(e.target.files!)]);
    }
  };

  const removeFile = (indexToRemove: number) => {
    if (isSending) return; 
    setFileQueue(prev => prev.filter((_, index) => index !== indexToRemove));
  };

  const sendBatch = async () => {
    if (fileQueue.length === 0 || isSending) return;
    setIsSending(true); 
    try {
      for (let i = 0; i < fileQueue.length; i++) {
        const file = fileQueue[i];
        setStatus(`Sending [${i + 1}/${fileQueue.length}]: ${file.name}...`);
        await sendFile(file, (p) => setSendProgress({ ...p, index: i + 1, count: fileQueue.length }));
      }
      setStatus("All Files Sent.");
      setFileQueue([]); 
      setShowToast(true);
      setTimeout(() => setShowToast(false), 1500);
    } catch (error) {
      console.error("Transfer failed", error);
      setStatus("Transfer Interrupted.");
    } finally {
      setIsSending(false); 
      setSendProgress(null);
    }
  };

  const startBroadcast = async () => {
    setTransferMode("SEND");
    setStatus("Generating Code...");
    isSelfDisconnecting.current = false;
    try {
      const id = await createRoom(
        () => {
          setStatus("Connected! Ready to share.");
          setIsConnected(true);
        },
        (blob, name) => console.log("Received back:", name),
        () => {
            if (!isSelfDisconnecting.current) handleDisconnect(true);
        },
        (health) => setLinkWarning(linkWarningFor(health))
      );
      rememberRoom(id);
      setRoomId(id);
      setStatus("Waiting for someone to connect...");
    } catch (e) {
      setStatus("Connection Error");
    }
  };

  const tuneFrequency = async (manualId?: string) => {
    const targetId = manualId || roomId;
    if (!targetId) return;
    setStatus(`Connecting to ${targetId}...`);
    isSelfDisconnecting.current = false;
    try {
      await joinRoom(
        targetId,
        () => {
          setStatus("Connected! Waiting for files...");
          setIsConnected(true);
        },
        (blob, fileName) => {
          setStatus("File received.");
          const url = URL.createObjectURL(blob);
          setReceivedFiles(prev => [...prev, { name: fileName, data: url }]);
          setReceiveProgress(null);
        },
        () => {
            if (!isSelfDisconnecting.current) handleDisconnect(true);
        },
        (health) => setLinkWarning(linkWarningFor(health)),
        (p) => setReceiveProgress(p.done >= p.total && !p.error ? null : p)
      );
      rememberRoom(targetId);
    } catch (err) {
      setNotice({ title: "Code not found", message: "That code does not match an open room, or the connection no longer exists. Check the six digits with the sender and try again." });
      setStatus("Connection Failed");
    }
  };

  const handleScanSuccess = (decodedText: string) => {
    setIsScanning(false);
    setRoomId(decodedText);
    tuneFrequency(decodedText);
  };

  const handleScanFileUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const html5QrCode = new Html5Qrcode("reader");
    try {
      const result = await html5QrCode.scanFile(file, true);
      handleScanSuccess(result);
    } catch (err) {
      setNotice({ title: "No QR code found", message: "We could not find a valid QR code in that image. Try a clearer or closer photo." });
    }
  };

  useEffect(() => {
    if (isScanning && transferMode === "RECEIVE") {
      const html5QrCode = new Html5Qrcode("reader");
      const config = { fps: 10, qrbox: { width: 250, height: 250 } };
      html5QrCode.start(
        { facingMode: "environment" }, 
        config, 
        (decodedText) => {
          handleScanSuccess(decodedText);
          html5QrCode.stop().catch(err => console.error(err));
        },
        () => {}
      ).catch(err => console.error("Error starting scanner", err));

      return () => {
        if(html5QrCode.isScanning) {
            html5QrCode.stop().catch(err => console.error("Stop failed", err));
        }
      };
    }
  }, [isScanning]);

  const handleShare = async () => {
    if (!roomId) return;
    try {
        if (qrRef.current) {
            const svg = qrRef.current.querySelector("svg");
            if (svg) {
                const svgData = new XMLSerializer().serializeToString(svg);
                const canvas = document.createElement("canvas");
                const ctx = canvas.getContext("2d");
                const img = new Image();
                const svgBlob = new Blob([svgData], {type: "image/svg+xml;charset=utf-8"});
                const url = URL.createObjectURL(svgBlob);

                img.onload = async () => {
                    canvas.width = 200;
                    canvas.height = 200;
                    if (ctx) {
                        ctx.fillStyle = "#FFFFFF";
                        ctx.fillRect(0, 0, canvas.width, canvas.height);
                        ctx.drawImage(img, 10, 10, 180, 180);
                    }
                    URL.revokeObjectURL(url);
                    canvas.toBlob(async (blob) => {
                        if (blob) {
                            const file = new File([blob], `ghost_drop_${roomId}.png`, { type: "image/png" });
                            if (navigator.canShare && navigator.canShare({ files: [file] })) {
                                await navigator.share({
                                    files: [file],
                                    title: "RippleIt Access Code",
                                    text: `Scan this QR to connect to my device. Code: ${roomId}`
                                });
                                return;
                            }
                        }
                        shareTextFallback();
                    });
                };
                img.src = url;
                return;
            }
        }
        shareTextFallback();
    } catch (err) {
        shareTextFallback();
    }
  };

  const shareTextFallback = async () => {
      if (navigator.share) {
          await navigator.share({ title: "RippleIt Access Code", text: roomId });
      } else {
          copyToClipboard();
      }
  };
  
  const downloadFile = (file: {name: string, data: string}) => {
    const link = document.createElement("a");
    link.href = file.data;
    link.download = file.name;
    link.click();
  };
  
  // --- STEGANOGRAPHY LOGIC ---
  const handleStegUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setFileName(file.name);
      const reader = new FileReader();
      reader.onload = (event) => {
        setSelectedImage(event.target?.result as string);
        setDecodedMessage("");
      };
      reader.readAsDataURL(file);
    }
  };

  const xorEncrypt = (text: string, key: string) => {
    let result = "";
    for (let i = 0; i < text.length; i++) {
      result += String.fromCharCode(text.charCodeAt(i) ^ key.charCodeAt(i % key.length));
    }
    return result;
  };

  const processSteganography = async () => {
    if (!selectedImage) return;
    const ENCRYPTION_KEY = "GHOST_PROTOCOL_V1";

    setIsProcessing(true);
    setDecodedMessage("");

    if (stegMode === "DECODE") {
        setIsImageScanning(true);
        await new Promise(resolve => setTimeout(resolve, 2000));
        setIsImageScanning(false);
    }

    const img = new Image();
    img.crossOrigin = "Anonymous"; 
    img.src = selectedImage;

    img.onerror = () => {
        setNotice({ title: "Image would not load", message: "Please try a different image." });
        setIsProcessing(false);
    };

    img.onload = () => {
        const canvas = canvasRef.current;
        if (!canvas) { setIsProcessing(false); return; }
        const ctx = canvas.getContext("2d");
        if (!ctx) { setIsProcessing(false); return; }

        canvas.width = img.width;
        canvas.height = img.height;
        ctx.drawImage(img, 0, 0);
        
        try {
            const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
            const data = imageData.data;

            if (stegMode === "ENCODE") {
                 const encryptedMsg = xorEncrypt(secretMessage, ENCRYPTION_KEY);
                 const payload = encryptedMsg + "|EOF|";

                 let binaryMessage = "";
                 for (let i = 0; i < payload.length; i++) {
                     binaryMessage += payload.charCodeAt(i).toString(2).padStart(8, "0");
                 }
                 
                 if (binaryMessage.length > (data.length / 4) * 3) {
                     setNotice({ title: "Message too long", message: "That message does not fit in this image. Shorten it or choose a larger image." });
                     setIsProcessing(false);
                     return;
                 }

                 let bitIndex = 0;
                 for (let i = 0; i < data.length; i += 4) {
                     if (bitIndex >= binaryMessage.length) break;
                     for (let j = 0; j < 3; j++) {
                         if (bitIndex < binaryMessage.length) {
                             data[i + j] = (data[i + j] & 254) | parseInt(binaryMessage[bitIndex]);
                             bitIndex++;
                         }
                     }
                 }
                 ctx.putImageData(imageData, 0, 0);
                 const link = document.createElement("a");
                 link.download = "secure_image_message.png";
                 link.href = canvas.toDataURL("image/png");
                 link.click();
             } else {
                 let binaryMessage = "";
                 let rawText = "";
                 
                 for (let i = 0; i < data.length; i += 4) {
                     for (let j = 0; j < 3; j++) {
                         binaryMessage += (data[i + j] & 1).toString();
                     }
                 }

                 for (let i = 0; i < binaryMessage.length; i += 8) {
                     const byte = binaryMessage.slice(i, i + 8);
                     const char = String.fromCharCode(parseInt(byte, 2));
                     rawText += char;
                     if (rawText.endsWith("|EOF|")) {
                         rawText = rawText.slice(0, -5);
                         break;
                     }
                 }

                 const finalMessage = xorEncrypt(rawText, ENCRYPTION_KEY);
                 if (/[\x00-\x08\x0E-\x1F]/.test(finalMessage)) {
                     setDecodedMessage("⚠️ Error: No hidden message found in this image.");
                 } else {
                     setDecodedMessage(finalMessage);
                 }
             }
        } catch (e) {
            console.error(e);
            setNotice({ title: "Could not process the image", message: "The image format might not be supported. Try a PNG or JPG." });
        } finally {
            setIsProcessing(false);
        }
    };
  };

  // --- RENDER ---
  return (
    <div className="ripple-scope relative min-h-screen overflow-x-clip bg-ripple-mint font-body text-ripple-ink">

      <canvas ref={canvasRef} className="hidden" />

      {/* --- ABOUT MODAL --- */}
      {showAboutModal && (
        <RippleDialog labelledBy="about-heading" onClose={() => setShowAboutModal(false)} className="max-w-lg">
          <div className="mb-4 flex items-center justify-between gap-4">
            <h2 id="about-heading" className="font-display text-2xl font-extrabold">About RippleIt</h2>
            <button onClick={() => setShowAboutModal(false)} aria-label="Close" className="flex h-10 w-10 items-center justify-center rounded-pill hover:bg-ripple-mint-deep/60">
              <X size={20} aria-hidden="true" />
            </button>
          </div>
          <p className="mb-6 text-base leading-relaxed">
            RippleIt is a direct device-to-device file sharing tool. Your files travel directly between devices, and nothing is ever stored on any servers.
          </p>
          <div className="space-y-6">
            <div>
              <h3 className="mb-2 flex items-center gap-2 font-display text-base font-extrabold">
                <Upload className="h-4 w-4" aria-hidden="true" /> How to send files
              </h3>
              <ol className="list-inside list-decimal space-y-1.5 text-base">
                <li>Click <strong>Send Files</strong> to get a six-digit code.</li>
                <li>Share the code (or the QR) with the receiver.</li>
                <li>Pick the files you want to share and send them.</li>
              </ol>
            </div>
            <div>
              <h3 className="mb-2 flex items-center gap-2 font-display text-base font-extrabold">
                <Download className="h-4 w-4" aria-hidden="true" /> How to receive files
              </h3>
              <ol className="list-inside list-decimal space-y-1.5 text-base">
                <li>Click <strong>Receive Files</strong>.</li>
                <li>Enter the six-digit code from the sender.</li>
                <li>Wait for the files to arrive and save them.</li>
              </ol>
            </div>
          </div>
          <button onClick={() => setShowAboutModal(false)} className="mt-8 inline-flex h-14 w-full items-center justify-center rounded-pill bg-ripple-coral font-bold text-ripple-ink hover:brightness-95">Got it</button>
        </RippleDialog>
      )}

      {/* --- SCANNER MODAL --- */}
      {isScanning && (
        <RippleDialog labelledBy="scan-heading" onClose={() => setIsScanning(false)}>
          <div className="mb-4 flex items-center justify-between gap-4">
            <h2 id="scan-heading" className="font-display text-2xl font-extrabold">Scan their QR code</h2>
            <button onClick={() => setIsScanning(false)} aria-label="Close scanner" className="flex h-10 w-10 items-center justify-center rounded-pill hover:bg-ripple-mint-deep/60">
              <X size={20} aria-hidden="true" />
            </button>
          </div>
          <div className="relative flex h-[300px] items-center justify-center overflow-hidden rounded-field bg-ripple-ink">
            <div id="reader" className="h-full w-full"></div>
          </div>
          <p className="mt-3 text-sm">Line the QR code up inside the frame.</p>
          <button
            onClick={() => fileInputRef.current?.click()}
            className="mt-4 inline-flex h-14 w-full items-center justify-center gap-2 rounded-pill border-2 border-ripple-teal font-bold hover:bg-ripple-mint-deep/60"
          >
            <ImageIcon size={18} aria-hidden="true" /> Use a picture from your gallery
          </button>
          <input type="file" accept="image/*" ref={fileInputRef} onChange={handleScanFileUpload} className="hidden" />
        </RippleDialog>
      )}

      {/* --- DISCONNECT MODAL --- */}
      {showExitModal && (
        <RippleDialog labelledBy="exit-heading" onClose={() => setShowExitModal(false)} className="max-w-sm">
          <div className="flex flex-col items-center gap-4 text-center">
            <div className="flex h-14 w-14 items-center justify-center rounded-full bg-ripple-mint-deep">
              <AlertTriangle size={26} aria-hidden="true" />
            </div>
            <h2 id="exit-heading" className="font-display text-2xl font-extrabold">Connection closed</h2>
            <p className="text-base">The other device closed the connection.</p>
            <button onClick={() => setShowExitModal(false)} className="mt-2 inline-flex h-14 w-full items-center justify-center rounded-pill bg-ripple-coral font-bold text-ripple-ink hover:brightness-95">Back</button>
          </div>
        </RippleDialog>
      )}

      {/* --- NOTICE (replaces alert) --- */}
      {notice && <NoticeDialog title={notice.title} message={notice.message} onClose={() => setNotice(null)} />}

      {/* --- INFO TOAST --- */}
      {info && (
        <div role="status" className="fixed bottom-24 left-1/2 z-50 w-[calc(100%-2rem)] max-w-md -translate-x-1/2">
          <p className="rounded-panel bg-ripple-teal px-5 py-3 text-center text-sm font-bold text-white">{info}</p>
        </div>
      )}

      {/* --- SUCCESS TOAST --- */}
      {showToast && (
        <div role="status" className="fixed bottom-10 left-1/2 z-50 -translate-x-1/2">
          <div className="flex items-center gap-3 rounded-pill bg-ripple-teal px-6 py-3 text-white">
            <Check size={18} strokeWidth={3} aria-hidden="true" />
            <span className="text-sm font-bold">Files sent</span>
          </div>
        </div>
      )}

      <div className="relative z-10 mx-auto max-w-5xl space-y-8 p-5 md:p-12">

        {/* --- NAVBAR --- */}
        <nav className="flex items-center justify-between gap-3">
          <Link href="/" aria-label="RippleIt home" className="flex min-w-0 items-center gap-3 rounded-pill">
            <RippleMark className="h-10 w-10 shrink-0 md:h-12 md:w-12" />
            <div className="min-w-0">
              <h1 className="font-display text-lg font-extrabold leading-tight min-[400px]:text-xl">RippleIt</h1>
              <p className="text-sm">Dashboard</p>
            </div>
          </Link>
          <button
            onClick={() => setShowAboutModal(true)}
            className="inline-flex h-11 shrink-0 items-center gap-2 rounded-pill border-2 border-ripple-teal px-4 text-sm font-bold hover:bg-ripple-mint-deep/60"
          >
            <Info className="h-4 w-4" aria-hidden="true" /> About
          </button>
        </nav>

        <main className="space-y-8">
        {/* --- TABS --- */}
        <div role="tablist" aria-label="What do you want to do?" className="mx-auto grid max-w-md grid-cols-2 gap-3">
          {([["GHOST_DROP", "Share Files"], ["STEGANOGRAPHY", "Hide Secret Message"]] as const).map(([tab, label]) => (
            <button
              key={tab}
              role="tab"
              aria-selected={activeTab === tab}
              onClick={() => setActiveTab(tab)}
              className={`inline-flex h-12 items-center justify-center rounded-pill px-3 text-sm font-bold transition-colors min-[400px]:text-base ${
                activeTab === tab ? "bg-ripple-teal text-white" : "border-2 border-ripple-teal hover:bg-ripple-mint-deep/60"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="transition-all duration-300 ease-in-out">
          
          {/* --- GHOSTDROP TAB --- */}
          {activeTab === "GHOST_DROP" && (
            <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4 }}>
              {transferMode === "IDLE" && (
                <div className="mx-auto max-w-3xl space-y-5">
                <div role="radiogroup" aria-label="How should the files travel?" className="mx-auto grid max-w-md grid-cols-2 gap-3">
                  {([["DIRECT", "Direct"], ["STASH", "Stash"]] as const).map(([value, label]) => (
                    <button
                      key={value}
                      role="radio"
                      aria-checked={shareMode === value}
                      onClick={() => setShareMode(value)}
                      className={`inline-flex h-11 items-center justify-center rounded-pill px-3 text-sm font-bold transition-colors ${
                        shareMode === value ? "bg-ripple-coral text-white" : "border-2 border-ripple-teal hover:bg-ripple-mint-deep/60"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <p className="text-center text-base">
                  {shareMode === "DIRECT"
                    ? "Straight to the other device. Nothing is stored anywhere."
                    : "Kept for up to 15 minutes so several people can download. Encrypted before it leaves your device."}
                </p>
                {shareMode === "STASH" ? (
                  <div className="rounded-panel border-2 border-dashed border-ripple-teal bg-ripple-mint-soft p-7 text-center">
                    <span className="block font-display text-2xl font-extrabold">Stash is on its way</span>
                    <span className="mt-2 block text-base">For now, use Direct to share files.</span>
                  </div>
                ) : (
                <div className="grid gap-5 md:grid-cols-2">
                  {([
                    { title: "Send Files", text: "Send files directly to another device.", icon: Radio, onClick: startBroadcast },
                    { title: "Receive Files", text: "Enter a code to receive files.", icon: Signal, onClick: () => { setRoomId(""); setTransferMode("RECEIVE"); } },
                  ] as const).map(({ title, text, icon: Icon, onClick }) => (
                    <button
                      key={title}
                      onClick={onClick}
                      className="rounded-panel border-2 border-ripple-teal bg-ripple-mint-soft p-7 text-left transition-colors hover:bg-ripple-mint-deep/60"
                    >
                      <span className="mb-6 flex h-14 w-14 items-center justify-center rounded-full bg-ripple-teal text-white">
                        <Icon className="h-6 w-6" aria-hidden="true" />
                      </span>
                      <span className="block font-display text-2xl font-extrabold">{title}</span>
                      <span className="mt-2 block text-base">{text}</span>
                    </button>
                  ))}
                </div>
                )}
                </div>
              )}

              {/* --- SENDER UI --- */}
              {transferMode === "SEND" && !isConnected && (
                <SenderWaiting
                  roomId={roomId}
                  qrRef={qrRef}
                  fileCount={fileQueue.length}
                  isCopied={isCopied}
                  isLinkCopied={isLinkCopied}
                  linkWarning={linkWarning}
                  onCopy={copyToClipboard}
                  onShare={handleShare}
                  onShareLink={shareLink}
                  onClose={() => handleDisconnect(false)}
                />
              )}
              {transferMode === "SEND" && isConnected && (
                <SenderQueue
                  files={fileQueue}
                  onAddFiles={handleQueueFiles}
                  onRemove={removeFile}
                  onSend={sendBatch}
                  isSending={isSending}
                  progress={sendProgress}
                  onClose={() => handleDisconnect(false)}
                  linkWarning={linkWarning}
                />
              )}

              {/* --- RECEIVER UI --- */}
              {transferMode === "RECEIVE" && !isConnected && (
                <ReceiverCode
                  code={roomId}
                  onCodeChange={setRoomId}
                  onSubmit={() => tuneFrequency()}
                  onScan={() => setIsScanning(true)}
                  onClose={() => handleDisconnect(false)}
                  linkWarning={linkWarning}
                  status={/^(Connecting|Connection Failed)/.test(status) ? status : ""}
                />
              )}
              {transferMode === "RECEIVE" && isConnected && (
                <ReceiverProgress
                  progress={receiveProgress}
                  files={receivedFiles}
                  onSave={downloadFile}
                  onClose={() => handleDisconnect(false)}
                  linkWarning={linkWarning}
                />
              )}
            </motion.div>
          )}

          {/* --- STEGANOGRAPHY TAB --- */}
          {activeTab === "STEGANOGRAPHY" && (
            <StegScreen
              mode={stegMode}
              onModeChange={(m) => { setStegMode(m); setSelectedImage(null); setFileName("") }}
              imageSource={imageSource}
              onImageSourceChange={setImageSource}
              selectedImage={selectedImage}
              fileName={fileName}
              onUpload={handleStegUpload}
              message={secretMessage}
              onMessageChange={setSecretMessage}
              aiPrompt={aiPrompt}
              onAiPromptChange={setAiPrompt}
              onRandomizePrompt={randomizePrompt}
              onGenerate={generateAiImage}
              isGenerating={isGenerating}
              isProcessing={isProcessing}
              scanOverlay={<ImageScanner isScanning={isImageScanning} />}
              onSubmit={processSteganography}
              decodedMessage={decodedMessage}
              revealedContent={<ScrambleText text={decodedMessage} />}
              isDecodedCopied={isDecodedCopied}
              onCopyDecoded={copyDecodedText}
            />
          )}
        </div>
        </main>
      </div>
    </div>
  )
}

// --- 2. EXPORT DEFAULT WRAPPED IN SUSPENSE ---
export default function GhostPage() {
  return (
    <Suspense fallback={
        <div className="min-h-screen flex items-center justify-center bg-ripple-mint text-ripple-teal">
            <Loader2 className="animate-spin motion-reduce:animate-none w-10 h-10" aria-label="Loading" />
        </div>
    }>
        <GhostContent />
    </Suspense>
  );
}
