import { Bot, Shield, Terminal, Power, Settings, RefreshCw, QrCode, LayoutDashboard, Puzzle, Image as ImageIcon, Volume2, Globe, MessageSquare, Link, Zap, PhoneOff, Users, X, Loader2 } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import React, { useState, useEffect } from 'react';
import QRCode from 'react-qr-code';

type Tab = 'dashboard' | 'security' | 'features' | 'settings';

type BotStatus = 'offline' | 'connecting' | 'online';

function normalizeStatus(raw: unknown): BotStatus {
  if (raw === 'online') return 'online';
  if (raw === 'connecting' || raw === 'starting') return 'connecting';
  return 'offline';
}

export default function Dashboard() {
  const [status, setStatus] = useState<BotStatus>('offline');
  const [statusMessage, setStatusMessage] = useState('Disconnected');
  const [activeTab, setActiveTab] = useState<Tab>('dashboard');
  const [showPairingModal, setShowPairingModal] = useState(false);
  const [phoneNumber, setPhoneNumber] = useState('');
  const [pairingState, setPairingState] = useState<'idle' | 'generating' | 'code' | 'qr'>('idle');
  const [pairingCode, setPairingCode] = useState('');
  const [linkMethod, setLinkMethod] = useState<'qr' | 'code'>('qr');
  const [consoleLogs, setConsoleLogs] = useState<string[]>([
    '[SYSTEM] Tarik Bot Control Panel Initialized',
    '[SYSTEM] Advanced modules loaded.',
    '[SYSTEM] Awaiting user command...',
  ]);

  const addLog = (log: string) => {
    setConsoleLogs(prev => [...prev.slice(-14), log]);
  };

  useEffect(() => {
    const fetchStatus = async () => {
      try {
        const res = await fetch('/api/whatsapp/status');
        const data = await res.json();
        const nextStatus = normalizeStatus(data.status);

        setStatus((prev) => {
          if (prev !== nextStatus) {
            addLog(`[SYSTEM] Bot status: ${nextStatus}`);
          }
          return nextStatus;
        });

        if (typeof data.message === 'string' && data.message) {
          setStatusMessage(data.message);
        }

        if (data.qr && linkMethod === 'qr' && pairingState !== 'qr') {
           setPairingCode(data.qr);
           setPairingState('qr');
           addLog('[AUTH] New QR code received.');
        } else if (data.qr && linkMethod === 'qr') {
           setPairingCode(data.qr);
        } else if (!data.qr && pairingState === 'generating' && linkMethod === 'qr' && nextStatus === 'online') {
           setPairingState('idle');
        }

        if (data.qr && pairingState === 'generating' && linkMethod === 'qr') {
           setPairingCode(data.qr);
           setPairingState('qr');
           addLog('[AUTH] New QR code received.');
        }

        if (nextStatus === 'online' && (pairingState === 'qr' || pairingState === 'code' || pairingState === 'generating')) {
           closePairingModal();
           addLog('[SUCCESS] Paired successfully!');
        }

      } catch {
        setStatusMessage('Cannot reach bot API');
      }
    };
    
    fetchStatus();
    const int = setInterval(fetchStatus, 2000);
    return () => clearInterval(int);
  }, [linkMethod, pairingState]);

  const handleStart = async () => {
    setStatus('connecting');
    setStatusMessage('Starting Baileys connection...');
    addLog('[SYSTEM] Booting core engine...');
    try {
      await fetch('/api/whatsapp/start', { method: 'POST' });
    } catch {
      setStatus('offline');
      addLog('[ERROR] Failed to start bot.');
    }
  };

  const handleStop = async () => {
    setStatus('offline');
    setStatusMessage('Offline (stopped)');
    addLog('[SYSTEM] Terminating connection...');
    try {
      await fetch('/api/whatsapp/stop', { method: 'POST' });
      addLog('[SUCCESS] Bot disconnected safely.');
    } catch {
      addLog('[ERROR] Failed to stop bot.');
    }
  };

  const handleRestart = async () => {
    setStatus('connecting');
    setStatusMessage('Restarting...');
    addLog('[SYSTEM] Restarting WhatsApp engine...');
    try {
      await fetch('/api/whatsapp/restart', { method: 'POST' });
      addLog('[SUCCESS] Restart requested.');
    } catch {
      setStatus('offline');
      addLog('[ERROR] Failed to restart bot.');
    }
  };

  const handleGenerateCode = async () => {
    if (linkMethod === 'code' && !phoneNumber) return;
    setPairingState('generating');
    
    if (linkMethod === 'code') {
      addLog(`[AUTH] Requesting pair code for ${phoneNumber}...`);
      try {
        const res = await fetch('/api/whatsapp/paircode', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ phone: phoneNumber }),
        });
        const data = await res.json();
        if (data.success && data.code) {
          setPairingCode(data.code);
          setPairingState('code');
          addLog(`[SUCCESS] Pairing code generated: ${data.code}`);
        } else {
          setPairingState('idle');
          addLog(`[ERROR] Failed to generate code: ${data.message || 'Unknown'}`);
        }
      } catch (e) {
        setPairingState('idle');
        addLog(`[ERROR] Request failed.`);
      }
    } else {
      addLog(`[AUTH] Fetching QR code from backend...`);
      try {
        await fetch('/api/whatsapp/start', { method: 'POST' });
      } catch(e) {}
    }
  };

  const closePairingModal = () => {
    setShowPairingModal(false);
    setTimeout(() => {
      setPairingState('idle');
      setPhoneNumber('');
      setPairingCode('');
      setLinkMethod('qr');
    }, 300);
  };

  return (
    <div className="min-h-screen bg-neutral-950 text-neutral-100 font-sans selection:bg-emerald-500/30 flex flex-col md:flex-row">
      
      {/* Sidebar Navigation */}
      <nav className="w-full md:w-64 bg-neutral-900/50 flex-shrink-0 border-b md:border-b-0 md:border-r border-neutral-800 p-6 flex flex-col gap-8">
        <div className="flex items-center gap-3 px-2">
          <div className="p-2 bg-emerald-500/10 text-emerald-400 rounded-lg border border-emerald-500/20">
            <Bot className="w-6 h-6" />
          </div>
          <div>
            <h1 className="font-bold text-lg tracking-tight">Tarik Bot</h1>
            <p className="text-xs text-neutral-400">Control Panel v9.0.0</p>
          </div>
        </div>

        <div className="flex flex-row md:flex-col gap-2 overflow-x-auto md:overflow-visible pb-4 md:pb-0">
          <NavItem icon={<LayoutDashboard />} label="Dashboard" isActive={activeTab === 'dashboard'} onClick={() => setActiveTab('dashboard')} />
          <NavItem icon={<Shield />} label="Security" isActive={activeTab === 'security'} onClick={() => setActiveTab('security')} />
          <NavItem icon={<Puzzle />} label="Features & Media" isActive={activeTab === 'features'} onClick={() => setActiveTab('features')} />
          <NavItem icon={<Settings />} label="Settings" isActive={activeTab === 'settings'} onClick={() => setActiveTab('settings')} />
        </div>

        <div className="mt-auto hidden md:block">
           <div className={`p-4 rounded-xl border ${
             status === 'online'
               ? 'bg-emerald-500/10 border-emerald-500/20'
               : status === 'connecting'
                 ? 'bg-amber-500/10 border-amber-500/20'
                 : 'bg-neutral-900 border-neutral-800'
           }`}>
             <p className="text-xs font-medium text-neutral-400 mb-1">System Status</p>
             <div className="flex items-center gap-2">
               <span className={`w-2 h-2 rounded-full ${
                 status === 'online'
                   ? 'bg-emerald-500 animate-pulse'
                   : status === 'connecting'
                     ? 'bg-amber-500 animate-pulse'
                     : 'bg-red-500'
               }`} />
               <span className="text-sm font-medium">
                 {status === 'online' ? 'Online' : status === 'connecting' ? 'Connecting...' : 'Offline'}
               </span>
             </div>
             <p className="text-[11px] text-neutral-500 mt-2 leading-snug">{statusMessage}</p>
           </div>
        </div>
      </nav>

      {/* Main Content Area */}
      <main className="flex-1 p-6 md:p-10 lg:p-12 overflow-y-auto h-screen relative">
        <div className="max-w-5xl mx-auto space-y-8 pb-12">
          
          <header className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 border-b border-neutral-800 pb-6">
            <div>
              <h2 className="text-2xl font-bold capitalize">{activeTab.replace('-', ' ')}</h2>
              <p className="text-neutral-400 text-sm mt-1">Manage and monitor your bot instance.</p>
            </div>
            <div className="flex gap-3 w-full sm:w-auto">
              {status === 'offline' ? (
                <button onClick={handleStart} className="flex-1 sm:flex-none justify-center bg-emerald-500 hover:bg-emerald-400 text-neutral-950 flex items-center gap-2 px-5 py-2.5 rounded-xl font-medium transition-colors">
                  <Power className="w-4 h-4" /> Start Bot
                </button>
              ) : (
                <button onClick={handleStop} className="flex-1 sm:flex-none justify-center bg-red-500/10 text-red-500 hover:bg-red-500/20 flex items-center gap-2 px-5 py-2.5 rounded-xl font-medium transition-colors border border-red-500/20">
                  <Power className="w-4 h-4" /> Stop Bot
                </button>
              )}
            </div>
          </header>

          <motion.div 
            key={activeTab}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2 }}
            className="space-y-8"
          >
            {activeTab === 'dashboard' && (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                <div className="space-y-8">
                  <div className="grid grid-cols-2 gap-4">
                    <ActionCard icon={<QrCode />} title="Link Device" desc="Generate QR or Pair Code" onClick={() => setShowPairingModal(true)} />
                    <ActionCard icon={<RefreshCw />} title="Restart" desc="Reconnect WhatsApp engine" onClick={handleRestart} />
                  </div>
                  
                  <div className={`rounded-2xl border p-4 flex items-start gap-3 ${
                    status === 'online'
                      ? 'bg-emerald-500/10 border-emerald-500/20'
                      : status === 'connecting'
                        ? 'bg-amber-500/10 border-amber-500/20'
                        : 'bg-neutral-900 border-neutral-800'
                  }`}>
                    <span className={`mt-1 w-2.5 h-2.5 rounded-full flex-shrink-0 ${
                      status === 'online'
                        ? 'bg-emerald-500 animate-pulse'
                        : status === 'connecting'
                          ? 'bg-amber-500 animate-pulse'
                          : 'bg-red-500'
                    }`} />
                    <div>
                      <p className="text-sm font-medium text-white">
                        {status === 'online' ? 'Bot is live' : status === 'connecting' ? 'Bot is connecting' : 'Bot is offline'}
                      </p>
                      <p className="text-xs text-neutral-400 mt-1">{statusMessage}</p>
                      {status !== 'online' && (
                        <p className="text-xs text-neutral-500 mt-2">
                          Use Link Device to scan a QR code or enter a pairing code, then wait until status is Online.
                        </p>
                      )}
                    </div>
                  </div>
                  
                  {/* Terminal */}
                  <div className="bg-neutral-900 border border-neutral-800 rounded-2xl flex flex-col overflow-hidden h-[400px]">
                    <div className="flex items-center justify-between px-4 py-3 border-b border-neutral-800 bg-neutral-900/50">
                      <div className="flex items-center gap-2">
                        <Terminal className="w-4 h-4 text-neutral-400" />
                        <span className="text-sm font-mono text-neutral-400">Tarik Bot Terminal</span>
                      </div>
                    </div>
                    <div className="p-4 font-mono text-xs md:text-sm text-neutral-400 flex-1 overflow-y-auto bg-neutral-950 space-y-2 flex flex-col justify-end">
                      {consoleLogs.map((log, idx) => (
                        <p key={idx} className={log.includes('SUCCESS') || log.includes('ONLINE') ? 'text-emerald-400' : log.includes('ERROR') ? 'text-red-400' : 'text-neutral-400'}>
                          {log}
                        </p>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="space-y-6">
                   <div className="bg-neutral-900 border border-neutral-800 rounded-2xl p-6">
                     <h3 className="text-lg font-medium mb-4 flex items-center gap-2"><Settings className="w-5 h-5 text-neutral-400"/> Quick Summary</h3>
                     <div className="space-y-4">
                        <InfoRow label="Operating Mode" value="Public" />
                        <InfoRow label="Bot Prefix" value="Multiple [ . , ! / ]" />
                        <InfoRow label="Auto Read" value="Enabled" />
                        <InfoRow label="Anti-Delete" value="Active (Forward to Owner)" />
                        <InfoRow label="Database" value="Connected (SQLite)" />
                     </div>
                   </div>
                   
                   <div className="bg-emerald-500/10 border border-emerald-500/20 rounded-2xl p-6">
                      <h4 className="text-emerald-400 font-medium mb-2">Safe & Perfect Setup</h4>
                      <p className="text-sm text-neutral-400 leading-relaxed">
                        Tarik Bot is currently running with all safety protocols engaged. It will automatically filter malicious links, manage group spam, and gracefully handle media downloads.
                      </p>
                   </div>
                </div>
              </div>
            )}

            {activeTab === 'security' && (
              <div className="bg-neutral-900 border border-neutral-800 rounded-2xl p-6 md:p-8">
                <div className="mb-8">
                  <h3 className="text-lg font-medium text-white mb-2">Group & Chat Protection</h3>
                  <p className="text-neutral-400 text-sm">Keep your WhatsApp groups safe with automated moderation tools.</p>
                </div>
                <div className="space-y-2">
                  <ToggleRow icon={<Link />} label="Anti-Link (Kick)" description="Automatically remove users who post unauthorized group links." defaultOn={true} />
                  <ToggleRow icon={<Zap />} label="Anti-Spam Filter" description="Rate limit messages and ignore users flooding the chat." defaultOn={true} />
                  <ToggleRow icon={<PhoneOff />} label="Auto-Reject Calls" description="Automatically reject incoming audio and video calls with a warning message." defaultOn={true} />
                  <ToggleRow icon={<Users />} label="Group Only Mode" description="Bot will only respond to commands within group chats, ignoring DMs." defaultOn={false} />
                  <ToggleRow icon={<Shield />} label="Anti-Toxic" description="Detect and delete messages containing profanity or abusive language." defaultOn={true} />
                </div>
              </div>
            )}

            {activeTab === 'features' && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <FeatureCategory title="Media Downloaders" icon={<ImageIcon className="w-5 h-5" />}>
                  <ToggleRow label="YouTube DL" description="Support for downloading audio/video from YouTube." defaultOn={true} compact />
                  <ToggleRow label="TikTok DL" description="Download TikTok videos without watermark." defaultOn={true} compact />
                  <ToggleRow label="Instagram DL" description="Fetch reels, IGTV, and posts." defaultOn={true} compact />
                  <ToggleRow label="Facebook DL" description="Download public Facebook videos." defaultOn={true} compact />
                </FeatureCategory>

                <FeatureCategory title="AI & Utilities" icon={<Bot className="w-5 h-5" />}>
                  <ToggleRow label="AI Chatbot (Gemini/GPT)" description="Conversational AI for answering general questions." defaultOn={true} compact />
                  <ToggleRow label="Google Translator" description="Translate messages seamlessly." defaultOn={true} compact />
                  <ToggleRow label="Text-to-Speech (TTS)" description="Convert text queries into voice notes." defaultOn={true} compact />
                  <ToggleRow label="Sticker Maker" description="Auto-convert images/videos into stickers." defaultOn={true} compact />
                </FeatureCategory>

                <FeatureCategory title="Fun & Games" icon={<Puzzle className="w-5 h-5" />}>
                  <ToggleRow label="Trivia & Quizzes" description="Interactive games for group members." defaultOn={false} compact />
                  <ToggleRow label="Meme Generator" description="Fetch random memes from Reddit/APIs." defaultOn={true} compact />
                </FeatureCategory>
              </div>
            )}

            {activeTab === 'settings' && (
              <div className="bg-neutral-900 border border-neutral-800 rounded-2xl p-6 md:p-8 space-y-8">
                <div>
                  <h3 className="text-lg font-medium text-white mb-6">General Settings</h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                    <div>
                      <label className="block text-xs font-medium text-neutral-400 mb-2">Bot Profile Name</label>
                      <input type="text" defaultValue="Tarik Bot" className="w-full bg-neutral-950 border border-neutral-800 rounded-lg px-4 py-3 text-sm text-white focus:outline-none focus:border-emerald-500 transition-colors" />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-neutral-400 mb-2">Owner Phone Number(s)</label>
                      <input type="text" defaultValue="923000000000,923111111111" className="w-full bg-neutral-950 border border-neutral-800 rounded-lg px-4 py-3 text-sm text-white focus:outline-none focus:border-emerald-500 transition-colors" />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-neutral-400 mb-2">Command Prefix (Max 5)</label>
                      <input type="text" defaultValue=".,!,/" className="w-full bg-neutral-950 border border-neutral-800 rounded-lg px-4 py-3 text-sm text-white focus:outline-none focus:border-emerald-500 transition-colors" />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-neutral-400 mb-2">Timezone</label>
                      <input type="text" defaultValue="Asia/Karachi" className="w-full bg-neutral-950 border border-neutral-800 rounded-lg px-4 py-3 text-sm text-white focus:outline-none focus:border-emerald-500 transition-colors" />
                    </div>
                  </div>
                </div>

                <div className="pt-6 border-t border-neutral-800">
                   <h3 className="text-lg font-medium text-white mb-6">Behavior Configurations</h3>
                   <div className="space-y-4">
                     <ToggleRow label="Auto Read Messages" description="Bot will mark all incoming messages as read (blue ticks)." defaultOn={false} />
                     <ToggleRow label="Auto Typing Status" description="Show 'typing...' before sending a reply." defaultOn={true} />
                     <ToggleRow label="Auto React" description="React to commands with random emojis." defaultOn={true} />
                     <ToggleRow label="Always Online" description="Keep profile status perpetually online." defaultOn={true} />
                   </div>
                </div>

                <div className="pt-4 flex justify-end">
                  <button className="bg-emerald-500 hover:bg-emerald-400 text-neutral-950 font-medium px-6 py-2.5 rounded-xl transition-colors">
                    Save Configurations
                  </button>
                </div>
              </div>
            )}
          </motion.div>
        </div>

        {/* Pairing Modal */}
        <AnimatePresence>
          {showPairingModal && (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-neutral-950/80 backdrop-blur-sm">
              <motion.div
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.95 }}
                className="bg-neutral-900 border border-neutral-800 rounded-2xl shadow-2xl w-full max-w-md overflow-hidden relative"
              >
                <button 
                  onClick={closePairingModal}
                  className="absolute top-4 right-4 p-2 text-neutral-400 hover:bg-neutral-800 rounded-lg transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>
                
                <div className="p-6 pb-0">
                  <div className="w-12 h-12 bg-emerald-500/10 text-emerald-400 rounded-xl flex items-center justify-center mb-4">
                    <QrCode className="w-6 h-6" />
                  </div>
                  <h3 className="text-xl font-semibold text-white mb-2">Link with WhatsApp</h3>
                  
                  {pairingState === 'idle' && (
                    <div className="flex bg-neutral-950 p-1 rounded-xl mb-4">
                      <button
                        onClick={() => setLinkMethod('qr')}
                        className={`flex-1 py-1.5 text-sm font-medium rounded-lg transition-colors ${linkMethod === 'qr' ? 'bg-neutral-800 text-white' : 'text-neutral-400 hover:text-neutral-200'}`}
                      >
                        QR Code
                      </button>
                      <button
                        onClick={() => setLinkMethod('code')}
                        className={`flex-1 py-1.5 text-sm font-medium rounded-lg transition-colors ${linkMethod === 'code' ? 'bg-neutral-800 text-white' : 'text-neutral-400 hover:text-neutral-200'}`}
                      >
                        Pair Code
                      </button>
                    </div>
                  )}
                </div>

                <div className="px-6 pb-6">
                  {pairingState === 'idle' && (
                    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-4">
                      {linkMethod === 'code' ? (
                        <div>
                          <label className="block text-xs font-medium text-neutral-400 mb-2 mt-2">WhatsApp Number (with country code)</label>
                          <input 
                            type="text" 
                            placeholder="e.g. 923001234567" 
                            value={phoneNumber}
                            onChange={(e) => setPhoneNumber(e.target.value)}
                            className="w-full bg-neutral-950 border border-neutral-800 rounded-lg px-4 py-3 text-sm text-white focus:outline-none focus:border-emerald-500 transition-colors placeholder:text-neutral-600" 
                          />
                        </div>
                      ) : (
                        <p className="text-neutral-400 text-sm mb-4 mt-2">
                          Generate a QR code and scan it via WhatsApp's "Linked Devices" feature.
                        </p>
                      )}
                      <button 
                        onClick={handleGenerateCode}
                        disabled={linkMethod === 'code' && !phoneNumber}
                        className="w-full bg-emerald-500 disabled:opacity-50 hover:bg-emerald-400 text-neutral-950 font-medium py-3 rounded-xl transition-colors mt-2"
                      >
                        {linkMethod === 'code' ? 'Generate Code' : 'Generate QR Code'}
                      </button>
                    </motion.div>
                  )}

                  {pairingState === 'generating' && (
                    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="flex flex-col items-center justify-center py-8">
                      <Loader2 className="w-8 h-8 text-emerald-500 animate-spin mb-4" />
                      <p className="text-neutral-400 text-sm">
                        {linkMethod === 'code' ? 'Requesting code from WhatsApp servers...' : 'Generating secure QR Code...'}
                      </p>
                    </motion.div>
                  )}

                  {pairingState === 'code' && (
                    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="flex flex-col items-center justify-center py-6">
                      <p className="text-sm text-neutral-400 mb-4">Enter this code in your linked devices menu:</p>
                      <div className="bg-neutral-950 border border-neutral-800 rounded-xl w-full py-6 flex items-center justify-center p-4">
                        <span className="text-3xl font-mono tracking-widest font-bold text-white text-center">
                          {pairingCode}
                        </span>
                      </div>
                      <button 
                        onClick={closePairingModal}
                        className="w-full bg-neutral-800 hover:bg-neutral-700 text-white font-medium py-3 rounded-xl transition-colors mt-6"
                      >
                        Done
                      </button>
                    </motion.div>
                  )}

                  {pairingState === 'qr' && (
                    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="flex flex-col items-center justify-center py-6">
                      <p className="text-sm text-neutral-400 mb-6 text-center">Scan this QR code with your WhatsApp app.</p>
                      <div className="bg-white p-4 rounded-2xl flex items-center justify-center mb-6">
                        <QRCode 
                          value={pairingCode || "waiting"} 
                          size={192}
                          bgColor="#ffffff"
                          fgColor="#000000"
                          level="Q"
                        />
                      </div>
                      <button 
                        onClick={closePairingModal}
                        className="w-full bg-neutral-800 hover:bg-neutral-700 text-white font-medium py-3 rounded-xl transition-colors"
                      >
                        Done
                      </button>
                    </motion.div>
                  )}
                </div>
              </motion.div>
            </div>
          )}
        </AnimatePresence>

      </main>
    </div>
  );
}

// Subcomponents

function NavItem({ icon, label, isActive, onClick }: { icon: React.ReactNode, label: string, isActive: boolean, onClick: () => void }) {
  return (
    <button 
      onClick={onClick}
      className={`flex items-center gap-3 px-4 py-3 md:py-2.5 rounded-xl font-medium transition-colors whitespace-nowrap md:whitespace-normal ${
        isActive ? 'bg-neutral-800 text-white' : 'text-neutral-400 hover:text-neutral-200 hover:bg-neutral-800/50'
      }`}
    >
      <span className="w-5 h-5 flex-shrink-0">{icon}</span>
      <span className="text-sm">{label}</span>
    </button>
  );
}

function ActionCard({ icon, title, desc, onClick }: { icon: React.ReactNode, title: string, desc: string, onClick: () => void }) {
  return (
    <button 
      onClick={onClick}
      className="bg-neutral-900 border border-neutral-800 rounded-xl p-4 hover:border-neutral-700 hover:bg-neutral-800/50 transition-colors text-left flex items-start gap-3 group"
    >
      <div className="p-2 bg-neutral-800 rounded-lg group-hover:bg-neutral-700 transition-colors text-neutral-300">
        {React.cloneElement(icon as React.ReactElement, { className: 'w-4 h-4' })}
      </div>
      <div>
        <h4 className="text-white font-medium text-sm mb-0.5">{title}</h4>
        <p className="text-xs text-neutral-400">{desc}</p>
      </div>
    </button>
  );
}

function ToggleRow({ icon, label, description, defaultOn, compact = false }: { icon?: React.ReactNode, label: string, description: string, defaultOn: boolean, compact?: boolean }) {
  const [isOn, setIsOn] = useState(defaultOn);
  return (
    <div className={`flex items-center justify-between ${compact ? 'py-3' : 'py-4'} border-b border-neutral-800/50 last:border-0`}>
      <div className="flex gap-3 pr-4 items-start">
        {icon && (
           <div className="mt-0.5 text-neutral-400 p-1.5 bg-neutral-950 border border-neutral-800 rounded-md">
             {React.cloneElement(icon as React.ReactElement, { className: 'w-4 h-4' })}
           </div>
        )}
        <div>
          <p className="text-sm font-medium text-neutral-200">{label}</p>
          <p className="text-xs text-neutral-500 mt-1">{description}</p>
        </div>
      </div>
      <button 
        onClick={() => setIsOn(!isOn)}
        className={`relative inline-flex h-5 flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none w-9 ${isOn ? 'bg-emerald-500' : 'bg-neutral-700'}`}
      >
        <span className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${isOn ? 'translate-x-4' : 'translate-x-0'}`} />
      </button>
    </div>
  );
}

function InfoRow({ label, value }: { label: string, value: string }) {
  return (
    <div className="flex justify-between items-center py-2 border-b border-neutral-800/50 last:border-0 last:pb-0">
      <span className="text-sm text-neutral-400">{label}</span>
      <span className="text-sm font-medium text-white">{value}</span>
    </div>
  );
}

function FeatureCategory({ title, icon, children }: { title: string, icon: React.ReactNode, children: React.ReactNode }) {
  return (
    <div className="bg-neutral-900 border border-neutral-800 rounded-2xl overflow-hidden">
       <div className="px-5 py-4 border-b border-neutral-800 bg-neutral-900/50 flex items-center gap-3">
         <div className="text-emerald-400">{icon}</div>
         <h4 className="font-medium text-white text-sm">{title}</h4>
       </div>
       <div className="px-5 pb-2">
         {children}
       </div>
    </div>
  );
}

