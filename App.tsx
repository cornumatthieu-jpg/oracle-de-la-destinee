
import React, { useState, useCallback, useRef, useEffect } from 'react';
import { Card, DeckType, Interpretation, ReadingState, SavedReading } from './types';
import { RIDER_WAITE_CARDS, BELLINE_CARDS } from './constants';
import { getTarotInterpretation, generateSpeech, decodeBase64, decodeAudioData } from './geminiService';
import { Sparkles, Heart, Book, RefreshCcw, BookOpen, Layers, Volume2, VolumeX, User, AlertCircle, Wind, History, X, Trash2, Calendar, Volume1, Volume, ChevronUp, Eye } from 'lucide-react';

const STORAGE_KEY = 'oracle_destinee_history';
const MAX_HISTORY = 10;

const App: React.FC = () => {
  const [state, setState] = useState<ReadingState>({
    deckType: null,
    drawnCards: [],
    interpretation: null,
    isLoading: false,
    error: null,
  });

  const [voiceType, setVoiceType] = useState<'Kore' | 'Zephyr'>('Zephyr');
  const [isPlaying, setIsPlaying] = useState<string | null>(null);
  const [showConfirm, setShowConfirm] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [expandedReadingId, setExpandedReadingId] = useState<string | null>(null);
  const [isAmbientOn, setIsAmbientOn] = useState(false);
  const [ambientVolume, setAmbientVolume] = useState(0.5);
  const [history, setHistory] = useState<SavedReading[]>([]);
  
  const audioContextRef = useRef<AudioContext | null>(null);
  const currentSourceRef = useRef<AudioBufferSourceNode | null>(null);
  
  const ambientGainRef = useRef<GainNode | null>(null);
  const ambientFilterRef = useRef<BiquadFilterNode | null>(null);
  const masterGainRef = useRef<GainNode | null>(null);

  // Charger l'historique au démarrage
  useEffect(() => {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) {
      try {
        setHistory(JSON.parse(saved));
      } catch (e) {
        console.error("Échec du chargement de l'historique", e);
      }
    }
  }, []);

  // Gestion des sons mystiques aléatoires
  useEffect(() => {
    let timeoutId: number;

    const scheduleNextSound = () => {
      if (!isAmbientOn || !audioContextRef.current) return;
      
      const delay = 5000 + Math.random() * 15000; // Entre 5 et 20 secondes
      timeoutId = window.setTimeout(() => {
        triggerEtherealSound();
        scheduleNextSound();
      }, delay);
    };

    if (isAmbientOn) {
      scheduleNextSound();
    }

    return () => clearTimeout(timeoutId);
  }, [isAmbientOn]);

  const triggerEtherealSound = () => {
    if (!audioContextRef.current || !masterGainRef.current) return;
    const ctx = audioContextRef.current;
    const now = ctx.currentTime;
    
    const type = Math.random() > 0.5 ? 'chime' : 'whisper';
    
    if (type === 'chime') {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const panner = ctx.createPanner();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(800 + Math.random() * 2000, now);
      panner.setPosition(Math.random() * 2 - 1, 0, 1);
      gain.gain.setValueAtTime(0, now);
      gain.gain.linearRampToValueAtTime(0.02 * ambientVolume, now + 0.1);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 2);
      osc.connect(gain);
      gain.connect(panner);
      panner.connect(masterGainRef.current);
      osc.start(now);
      osc.stop(now + 2.1);
    } else {
      const bufferSize = ctx.sampleRate * 2;
      const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) data[i] = Math.random() * 2 - 1;
      const noise = ctx.createBufferSource();
      noise.buffer = buffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1000 + Math.random() * 1000, now);
      filter.Q.setValueAtTime(5, now);
      const gain = ctx.createGain();
      const panner = ctx.createPanner();
      panner.setPosition(Math.random() * 2 - 1, 0, 1);
      gain.gain.setValueAtTime(0, now);
      gain.gain.linearRampToValueAtTime(0.01 * ambientVolume, now + 0.5);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 2);
      noise.connect(filter);
      filter.connect(gain);
      gain.connect(panner);
      panner.connect(masterGainRef.current);
      noise.start(now);
      noise.stop(now + 2.1);
    }
  };

  const saveToHistory = (cards: Card[], interpretation: Interpretation, deckType: DeckType) => {
    const newReading: SavedReading = {
      id: Date.now().toString(),
      date: new Date().toLocaleString('fr-FR', { dateStyle: 'long', timeStyle: 'short' }),
      deckType,
      cards,
      interpretation
    };
    const newHistory = [newReading, ...history].slice(0, MAX_HISTORY);
    setHistory(newHistory);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(newHistory));
  };

  const clearHistory = () => {
    setHistory([]);
    localStorage.removeItem(STORAGE_KEY);
  };

  const loadPastReading = (reading: SavedReading) => {
    stopAudio();
    setState({
      deckType: reading.deckType,
      drawnCards: reading.cards,
      interpretation: reading.interpretation,
      isLoading: false,
      error: null
    });
    setShowHistory(false);
    setExpandedReadingId(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const initAudioContext = () => {
    if (!audioContextRef.current) {
      audioContextRef.current = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 24000 });
      masterGainRef.current = audioContextRef.current.createGain();
      masterGainRef.current.connect(audioContextRef.current.destination);
    }
    if (audioContextRef.current.state === 'suspended') {
      audioContextRef.current.resume();
    }
  };

  const setupAmbientSound = () => {
    if (!audioContextRef.current || !masterGainRef.current) return;
    const ctx = audioContextRef.current;
    const bufferSize = 2 * ctx.sampleRate;
    const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const output = noiseBuffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) output[i] = Math.random() * 2 - 1;
    const whiteNoise = ctx.createBufferSource();
    whiteNoise.buffer = noiseBuffer;
    whiteNoise.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 400;
    filter.Q.value = 10;
    ambientFilterRef.current = filter;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    ambientGainRef.current = gain;
    whiteNoise.connect(filter);
    filter.connect(gain);
    gain.connect(masterGainRef.current);
    whiteNoise.start();
    const animateFilter = () => {
      if (!ambientFilterRef.current) return;
      const now = ctx.currentTime;
      const freq = 300 + Math.random() * 600;
      ambientFilterRef.current.frequency.exponentialRampToValueAtTime(freq, now + 2 + Math.random() * 3);
      setTimeout(animateFilter, 2000 + Math.random() * 3000);
    };
    animateFilter();
  };

  const toggleAmbient = () => {
    initAudioContext();
    if (!ambientGainRef.current) setupAmbientSound();
    const nextState = !isAmbientOn;
    setIsAmbientOn(nextState);
    if (ambientGainRef.current && audioContextRef.current) {
      const now = audioContextRef.current.currentTime;
      ambientGainRef.current.gain.linearRampToValueAtTime(nextState ? 0.05 * ambientVolume : 0, now + 1.5);
    }
  };

  const handleVolumeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const newVol = parseFloat(e.target.value);
    setAmbientVolume(newVol);
    if (ambientGainRef.current && audioContextRef.current && isAmbientOn) {
      ambientGainRef.current.gain.setTargetAtTime(0.05 * newVol, audioContextRef.current.currentTime, 0.1);
    }
  };

  const selectDeck = (type: DeckType) => {
    initAudioContext();
    setState(prev => ({ ...prev, deckType: type, drawnCards: [], interpretation: null, error: null }));
  };

  const handleInitialDrawClick = () => {
    initAudioContext();
    setShowConfirm(true);
  };

  const executeDraw = useCallback(async () => {
    if (!state.deckType) return;
    setShowConfirm(false);
    stopAudio();
    setState(prev => ({ ...prev, isLoading: true, error: null, interpretation: null }));
    const pool = state.deckType === 'rider-waite' ? RIDER_WAITE_CARDS : BELLINE_CARDS;
    const shuffled = [...pool].sort(() => 0.5 - Math.random());
    const selected = shuffled.slice(0, 3);
    setState(prev => ({ ...prev, drawnCards: selected }));
    try {
      const interpretation = await getTarotInterpretation(selected, state.deckType);
      setState(prev => ({ ...prev, interpretation, isLoading: false }));
      saveToHistory(selected, interpretation, state.deckType);
    } catch (err) {
      setState(prev => ({ ...prev, isLoading: false, error: "Les énergies sont instables. Réessayez plus tard." }));
    }
  }, [state.deckType, history, ambientVolume]);

  const playInterpretation = async (text: string, id: string) => {
    if (isPlaying === id) {
      stopAudio();
      return;
    }
    try {
      stopAudio();
      initAudioContext();
      setIsPlaying(id);
      const base64Audio = await generateSpeech(text, voiceType);
      const audioData = decodeBase64(base64Audio);
      const audioBuffer = await decodeAudioData(audioData, audioContextRef.current!);
      const source = audioContextRef.current!.createBufferSource();
      source.buffer = audioBuffer;
      source.connect(audioContextRef.current!.destination);
      source.onended = () => setIsPlaying(null);
      currentSourceRef.current = source;
      source.start();
    } catch (err) {
      console.error("Audio error", err);
      setIsPlaying(null);
    }
  };

  const stopAudio = () => {
    if (currentSourceRef.current) {
      try { currentSourceRef.current.stop(); } catch (e) {}
      currentSourceRef.current = null;
    }
    setIsPlaying(null);
  };

  const reset = () => {
    stopAudio();
    setState({ deckType: null, drawnCards: [], interpretation: null, isLoading: false, error: null });
  };

  const toggleExpandReading = (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    setExpandedReadingId(expandedReadingId === id ? null : id);
  };

  return (
    <div className="min-h-screen flex flex-col items-center p-4 md:p-8 relative overflow-hidden bg-[#0c0a09]">
      <div className="absolute top-[-10%] left-[-10%] w-[40%] h-[40%] bg-purple-900/20 blur-[120px] rounded-full pointer-events-none"></div>
      <div className="absolute bottom-[-10%] right-[-10%] w-[40%] h-[40%] bg-amber-900/10 blur-[120px] rounded-full pointer-events-none"></div>

      <header className="mb-12 text-center relative z-10 w-full max-w-5xl flex flex-col items-center">
        <div className="w-full flex justify-between items-start mb-6 md:mb-0">
          <div className="w-10 md:w-32 flex gap-2">
            <button 
              onClick={() => setShowHistory(true)}
              className="p-3 rounded-full bg-stone-900 border border-stone-800 text-stone-500 hover:text-amber-400 hover:border-amber-900/50 transition-all"
              title="Historique des tirages"
            >
              <History size={20} />
            </button>
          </div>
          <div className="flex-1 text-center">
            <h1 className="text-4xl md:text-6xl font-bold mb-2 tracking-widest text-transparent bg-clip-text bg-gradient-to-r from-amber-200 via-yellow-400 to-amber-200 uppercase font-cinzel">
              L'Oracle de la Destinée
            </h1>
            <p className="text-stone-400 italic text-sm md:text-base font-lora">Éclairez votre chemin à travers les arcanes</p>
          </div>
          <div className="w-auto md:w-48 flex items-center justify-end gap-3">
             {isAmbientOn && (
               <div className="hidden md:flex items-center gap-2 bg-stone-900/50 px-3 py-1.5 rounded-full border border-stone-800 animate-fadeIn">
                 <Volume1 size={14} className="text-stone-500" />
                 <input 
                  type="range" 
                  min="0" 
                  max="1" 
                  step="0.01" 
                  value={ambientVolume} 
                  onChange={handleVolumeChange}
                  className="w-16 accent-amber-500 cursor-pointer opacity-50 hover:opacity-100 transition-opacity"
                 />
                 <Volume size={14} className="text-stone-500" />
               </div>
             )}
             <button 
              onClick={toggleAmbient}
              className={`p-3 rounded-full transition-all border ${isAmbientOn ? 'bg-amber-500/20 border-amber-500 text-amber-200 shadow-[0_0_15px_rgba(245,158,11,0.3)]' : 'bg-stone-900 border-stone-800 text-stone-500 hover:text-stone-300'}`}
              title={isAmbientOn ? "Désactiver l'ambiance" : "Activer le vent mystique"}
            >
              <Wind size={20} className={isAmbientOn ? "animate-pulse" : ""} />
            </button>
          </div>
        </div>
      </header>

      {!state.deckType ? (
        <div className="flex flex-col items-center gap-8 w-full max-w-2xl relative z-10">
          <h2 className="text-2xl font-semibold mb-4 text-stone-200 font-cinzel">Choisissez votre support divinatoire</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 w-full font-lora">
            <button 
              onClick={() => selectDeck('rider-waite')}
              className="group p-8 border border-stone-800 bg-stone-900/50 rounded-2xl hover:border-amber-500/50 hover:bg-stone-800/80 transition-all duration-500 flex flex-col items-center gap-4 text-center"
            >
              <div className="w-16 h-16 bg-stone-800 rounded-full flex items-center justify-center group-hover:scale-110 transition-transform duration-500">
                <Layers className="text-amber-400 w-8 h-8" />
              </div>
              <h3 className="text-xl font-bold text-amber-200 font-cinzel">Tarot Rider-Waite</h3>
              <p className="text-stone-400 text-sm">Le classique universel. Riche en symbolisme ésotérique et en archétypes profonds.</p>
            </button>
            <button 
              onClick={() => selectDeck('belline')}
              className="group p-8 border border-stone-800 bg-stone-900/50 rounded-2xl hover:border-purple-500/50 hover:bg-stone-800/80 transition-all duration-500 flex flex-col items-center gap-4 text-center"
            >
              <div className="w-16 h-16 bg-stone-800 rounded-full flex items-center justify-center group-hover:scale-110 transition-transform duration-500">
                <Sparkles className="text-purple-400 w-8 h-8" />
              </div>
              <h3 className="text-xl font-bold text-purple-200 font-cinzel">Oracle de Belline</h3>
              <p className="text-stone-400 text-sm">Un oracle puissant fondé sur l'astrologie. Direct, intuitif et mystérieux.</p>
            </button>
          </div>
        </div>
      ) : (
        <main className="w-full max-w-5xl flex flex-col items-center gap-8 relative z-10">
          <div className="flex flex-wrap items-center justify-center gap-6 mb-4">
             <button 
                onClick={reset}
                className="text-stone-400 hover:text-white flex items-center gap-2 text-sm transition-colors border border-stone-800 px-4 py-2 rounded-full hover:bg-stone-900 font-lora"
              >
                <RefreshCcw size={16} /> Changer de deck
              </button>
              <div className="flex items-center bg-stone-900/80 border border-stone-800 rounded-full p-1 shadow-inner font-lora">
                <button 
                  onClick={() => { stopAudio(); setVoiceType('Zephyr'); }}
                  className={`flex items-center gap-2 px-4 py-1.5 rounded-full transition-all text-xs font-bold tracking-wider ${voiceType === 'Zephyr' ? 'bg-purple-600 text-white shadow-lg' : 'text-stone-500 hover:text-stone-300'}`}
                >
                  <User size={14} /> ORACLE FÉMININ
                </button>
                <button 
                  onClick={() => { stopAudio(); setVoiceType('Kore'); }}
                  className={`flex items-center gap-2 px-4 py-1.5 rounded-full transition-all text-xs font-bold tracking-wider ${voiceType === 'Kore' ? 'bg-blue-600 text-white shadow-lg' : 'text-stone-500 hover:text-stone-300'}`}
                >
                  <User size={14} /> ORACLE MASCULIN
                </button>
              </div>
          </div>

          {state.drawnCards.length === 0 ? (
            <div className="flex flex-col items-center gap-8 py-20 font-cinzel">
              <div className="relative w-48 h-72 group cursor-pointer" onClick={handleInitialDrawClick}>
                <div className="absolute inset-0 border-2 border-dashed border-amber-500/20 rounded-xl group-hover:border-amber-500/40 transition-colors"></div>
                <div className="absolute inset-2 bg-stone-900 rounded-lg flex items-center justify-center group-hover:bg-stone-800 transition-colors">
                  <span className="text-stone-500 group-hover:text-amber-200 text-center px-4 tracking-widest uppercase">CLIQUEZ POUR TIRER 3 CARTES</span>
                </div>
              </div>
              <button 
                onClick={handleInitialDrawClick}
                className="px-10 py-4 bg-gradient-to-r from-amber-600 to-amber-700 hover:from-amber-500 hover:to-amber-600 rounded-full font-bold tracking-widest text-white shadow-xl shadow-amber-900/20 transition-all transform hover:scale-105 active:scale-95"
              >
                INVOCATION DU SORT
              </button>
            </div>
          ) : (
            <>
              {state.isLoading ? (
                <div className="flex flex-col items-center justify-center py-24 w-full relative min-h-[400px]">
                  <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-64 h-64 bg-amber-500/20 rounded-full animate-aura blur-3xl"></div>
                  
                  <div className="relative flex gap-8 mb-12">
                    <div className="w-32 h-48 border border-amber-500/30 rounded-xl bg-stone-900/40 backdrop-blur-sm flex items-center justify-center animate-card-float-1">
                      <Sparkles className="text-amber-500/20 w-8 h-8" />
                    </div>
                    <div className="w-32 h-48 border border-amber-500/30 rounded-xl bg-stone-900/40 backdrop-blur-sm flex items-center justify-center animate-card-float-2">
                      <Sparkles className="text-amber-500/20 w-8 h-8" />
                    </div>
                    <div className="w-32 h-48 border border-amber-500/30 rounded-xl bg-stone-900/40 backdrop-blur-sm flex items-center justify-center animate-card-float-3">
                      <Sparkles className="text-amber-500/20 w-8 h-8" />
                    </div>
                  </div>

                  <div className="text-center relative z-10 font-lora">
                    <p className="text-amber-200 text-lg animate-pulse tracking-widest mb-2">Les esprits consultent le Grand Livre...</p>
                    <p className="text-stone-500 text-xs uppercase tracking-tighter opacity-50">L'Oracle déchiffre les énergies</p>
                  </div>
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-8 w-full animate-fadeIn">
                    {state.drawnCards.map((card, idx) => (
                      <div key={`${card.id}-${idx}`} className="flex flex-col items-center gap-4 group text-center animate-fadeIn" style={{animationDelay: `${idx * 200}ms`}}>
                        <div className="relative w-full aspect-[2/3.5] rounded-2xl overflow-hidden shadow-2xl ring-1 ring-stone-800 group-hover:ring-amber-300 transition-all duration-500 ease-out transform group-hover:-translate-y-4 group-hover:shadow-[0_20px_40px_rgba(245,158,11,0.2)]">
                           <img 
                            src={card.image} 
                            alt={card.name} 
                            className="w-full h-full object-cover grayscale-[0.2] group-hover:grayscale-0 transition-all duration-700"
                          />
                          <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-500"></div>
                          <div className="absolute bottom-4 left-0 right-0 text-center opacity-0 group-hover:opacity-100 transition-opacity duration-500 delay-100">
                            <span className="text-xs uppercase tracking-widest text-stone-300 font-cinzel">Position {idx + 1}</span>
                          </div>
                        </div>
                        <div className="flex flex-col gap-1">
                          <h4 className="text-xl font-cinzel text-stone-200 mt-2 transition-colors duration-500 group-hover:text-amber-200">{card.name}</h4>
                          <p className="text-xs text-amber-500/70 italic font-lora max-w-[200px]">{card.shortMeaning}</p>
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="w-full mt-4">
                    {state.interpretation ? (
                      <div className="grid grid-cols-1 lg:grid-cols-1 gap-8 animate-fadeIn font-lora">
                        <section className="bg-stone-900/40 border border-stone-800 p-8 rounded-3xl backdrop-blur-sm relative">
                          <div className="flex items-center justify-between mb-6">
                            <div className="flex items-center gap-3">
                              <BookOpen className="text-amber-400" size={24} />
                              <h3 className="text-2xl font-cinzel text-amber-200 uppercase tracking-wider">Le Message de l'Oracle</h3>
                            </div>
                            <button 
                              onClick={() => playInterpretation(state.interpretation!.summary, 'summary')}
                              className={`p-2 rounded-full transition-all ${isPlaying === 'summary' ? 'bg-amber-500 text-black animate-pulse' : 'bg-stone-800 text-amber-500 hover:bg-stone-700'}`}
                              title="Écouter le message"
                            >
                              {isPlaying === 'summary' ? <VolumeX size={20} /> : <Volume2 size={20} />}
                            </button>
                          </div>
                          <p className="text-lg md:text-xl leading-relaxed text-stone-300 italic mb-10 border-l-2 border-amber-500/30 pl-6">
                            {state.interpretation.summary}
                          </p>
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                            <div className="p-6 bg-rose-900/5 border border-rose-900/20 rounded-2xl relative transition-all hover:border-rose-900/40">
                              <div className="flex items-center justify-between mb-4">
                                <div className="flex items-center gap-3">
                                  <div className="w-8 h-8 rounded-full bg-rose-500/10 flex items-center justify-center border border-rose-500/20 shadow-[0_0_10px_rgba(244,63,94,0.1)]">
                                    <Heart className="text-rose-400" size={16} />
                                  </div>
                                  <h4 className="font-bold text-rose-200 uppercase tracking-wider font-cinzel">Amour</h4>
                                </div>
                                <button 
                                  onClick={() => playInterpretation(state.interpretation!.love, 'love')}
                                  className={`p-1.5 rounded-full transition-all ${isPlaying === 'love' ? 'bg-rose-500 text-white animate-pulse' : 'bg-stone-800 text-rose-400 hover:bg-stone-700'}`}
                                >
                                  {isPlaying === 'love' ? <VolumeX size={16} /> : <Volume2 size={16} />}
                                </button>
                              </div>
                              <p className="text-stone-300 leading-relaxed text-base">
                                {state.interpretation.love}
                              </p>
                            </div>
                            <div className="p-6 bg-blue-900/5 border border-blue-900/20 rounded-2xl relative transition-all hover:border-blue-900/40">
                              <div className="flex items-center justify-between mb-4">
                                <div className="flex items-center gap-3">
                                  <div className="w-8 h-8 rounded-full bg-blue-500/10 flex items-center justify-center border border-blue-500/20 shadow-[0_0_10px_rgba(59,130,246,0.1)]">
                                    <Book className="text-blue-400" size={16} />
                                  </div>
                                  <h4 className="font-bold text-blue-200 uppercase tracking-wider font-cinzel">Travail</h4>
                                </div>
                                <button 
                                  onClick={() => playInterpretation(state.interpretation!.work, 'work')}
                                  className={`p-1.5 rounded-full transition-all ${isPlaying === 'work' ? 'bg-blue-500 text-white animate-pulse' : 'bg-stone-800 text-blue-400 hover:bg-stone-700'}`}
                                >
                                  {isPlaying === 'work' ? <VolumeX size={16} /> : <Volume2 size={16} />}
                                </button>
                              </div>
                              <p className="text-stone-300 leading-relaxed text-base">
                                {state.interpretation.work}
                              </p>
                            </div>
                          </div>
                          <div className="mt-12 flex justify-center">
                            <button 
                              onClick={handleInitialDrawClick}
                              className="flex items-center gap-3 px-8 py-3 rounded-full border border-stone-700 hover:border-amber-500/50 hover:bg-stone-800 transition-all text-stone-300 hover:text-amber-200 font-lora"
                            >
                              <RefreshCcw size={18} /> Tirer de nouvelles cartes
                            </button>
                          </div>
                        </section>
                      </div>
                    ) : state.error ? (
                       <div className="text-red-400 text-center py-12 border border-red-900/20 bg-red-900/5 rounded-2xl font-lora">
                        <p>{state.error}</p>
                        <button onClick={handleInitialDrawClick} className="mt-4 underline">Réessayer</button>
                      </div>
                    ) : null}
                  </div>
                </>
              )}
            </>
          )}
        </main>
      )}

      {/* Boîte de dialogue de confirmation */}
      {showConfirm && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-fadeIn">
          <div className="bg-stone-900 border border-amber-500/30 p-8 rounded-3xl max-w-md w-full text-center shadow-[0_0_50px_rgba(245,158,11,0.1)] relative overflow-hidden">
            <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-transparent via-amber-500 to-transparent"></div>
            <div className="flex justify-center mb-6">
              <div className="w-16 h-16 rounded-full bg-amber-500/10 flex items-center justify-center border border-amber-500/20">
                <AlertCircle className="text-amber-400 w-8 h-8" />
              </div>
            </div>
            <h2 className="text-2xl font-cinzel text-amber-200 mb-4 tracking-wider uppercase">L'Heure du Destin</h2>
            <p className="text-stone-300 font-lora mb-8 leading-relaxed italic">
              Les cartes s'apprêtent à révéler les secrets de votre chemin. Êtes-vous prêt à recevoir le message des arcanes ?
            </p>
            <div className="flex flex-col gap-3">
              <button 
                onClick={executeDraw}
                className="w-full py-4 bg-amber-600 hover:bg-amber-500 text-white rounded-full font-bold tracking-widest transition-all transform hover:scale-[1.02] active:scale-95 shadow-lg shadow-amber-900/20"
              >
                OUI, JE SUIS PRÊT
              </button>
              <button 
                onClick={() => setShowConfirm(false)}
                className="w-full py-3 bg-transparent hover:bg-stone-800 text-stone-400 rounded-full font-medium transition-all"
              >
                PAS ENCORE
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Panneau Historique */}
      {showHistory && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/85 backdrop-blur-sm animate-fadeIn">
          <div className="bg-stone-900 border border-stone-800 w-full max-w-2xl max-h-[85vh] rounded-3xl overflow-hidden shadow-2xl flex flex-col relative">
            <header className="p-6 border-b border-stone-800 flex items-center justify-between bg-stone-900/80 sticky top-0 z-10">
              <div className="flex items-center gap-3">
                <History className="text-amber-500" />
                <h2 className="text-xl font-cinzel text-stone-200 tracking-widest uppercase">Mémoire de l'Oracle</h2>
              </div>
              <div className="flex items-center gap-4">
                {history.length > 0 && (
                  <button 
                    onClick={clearHistory}
                    className="text-stone-500 hover:text-red-400 p-2 transition-colors flex items-center gap-1 text-xs uppercase"
                  >
                    <Trash2 size={16} /> Effacer
                  </button>
                )}
                <button onClick={() => { setShowHistory(false); setExpandedReadingId(null); }} className="text-stone-400 hover:text-white p-1">
                  <X size={24} />
                </button>
              </div>
            </header>
            
            <div className="flex-1 overflow-y-auto p-6 scrollbar-thin scrollbar-thumb-stone-800 space-y-4">
              {history.length === 0 ? (
                <div className="flex flex-col items-center justify-center h-64 text-stone-500 italic">
                  <Sparkles size={48} className="mb-4 opacity-20" />
                  <p>Aucun tirage n'est encore gravé dans votre mémoire.</p>
                </div>
              ) : (
                <div className="space-y-4">
                  {history.map((reading) => (
                    <div
                      key={reading.id}
                      className={`rounded-2xl bg-stone-950 border transition-all duration-500 overflow-hidden ${expandedReadingId === reading.id ? 'border-amber-500/50 shadow-[0_0_30px_rgba(245,158,11,0.1)]' : 'border-stone-800 hover:border-stone-700'}`}
                    >
                      <div 
                        onClick={() => loadPastReading(reading)}
                        className="w-full text-left p-5 cursor-pointer group flex flex-col md:flex-row md:items-center gap-4"
                      >
                        <div className="flex-1">
                          <div className="flex items-center gap-2 text-amber-500/70 text-xs mb-2 uppercase font-cinzel">
                            <Calendar size={12} />
                            {reading.date}
                          </div>
                          <h4 className="text-stone-200 font-bold mb-1">
                            {reading.deckType === 'rider-waite' ? 'Tarot Rider-Waite' : 'Oracle de Belline'}
                          </h4>
                          <div className="text-stone-400 text-xs italic line-clamp-1 opacity-70">
                            {reading.cards.map(c => c.name).join(' • ')}
                          </div>
                        </div>
                        
                        <div className="flex items-center gap-4">
                          <div className="flex -space-x-3 overflow-hidden">
                            {reading.cards.map((card, i) => (
                              <img 
                                key={`${reading.id}-thumb-${i}`}
                                src={card.image} 
                                alt={card.name}
                                className="w-10 h-16 rounded object-cover border border-stone-900 group-hover:border-amber-500/20 transition-colors"
                              />
                            ))}
                          </div>
                          <button 
                            onClick={(e) => toggleExpandReading(e, reading.id)}
                            className={`p-2 rounded-full transition-all ${expandedReadingId === reading.id ? 'bg-amber-500 text-black' : 'bg-stone-900 text-stone-500 hover:text-amber-400 border border-stone-800'}`}
                            title="Voir plus de détails"
                          >
                            {expandedReadingId === reading.id ? <ChevronUp size={18} /> : <Eye size={18} />}
                          </button>
                        </div>
                      </div>

                      {/* Section détails "Voir plus" */}
                      <div className={`transition-all duration-500 ease-in-out bg-stone-900/30 border-t border-stone-800/50 ${expandedReadingId === reading.id ? 'max-h-[800px] p-6 opacity-100' : 'max-h-0 opacity-0 overflow-hidden'}`}>
                         <div className="space-y-6 font-lora">
                           <div className="border-l-2 border-amber-500/30 pl-4 italic text-stone-300 text-sm md:text-base leading-relaxed">
                              {reading.interpretation.summary}
                           </div>
                           <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                              <div className="p-4 bg-rose-900/5 border border-rose-900/10 rounded-xl">
                                <div className="flex items-center gap-2 mb-2 text-rose-300 text-xs font-bold uppercase font-cinzel">
                                  <Heart size={14} /> Amour
                                </div>
                                <p className="text-stone-400 text-xs md:text-sm leading-relaxed">{reading.interpretation.love}</p>
                              </div>
                              <div className="p-4 bg-blue-900/5 border border-blue-900/10 rounded-xl">
                                <div className="flex items-center gap-2 mb-2 text-blue-300 text-xs font-bold uppercase font-cinzel">
                                  <Book size={14} /> Travail
                                </div>
                                <p className="text-stone-400 text-xs md:text-sm leading-relaxed">{reading.interpretation.work}</p>
                              </div>
                           </div>
                           <div className="flex justify-end pt-2">
                             <button 
                               onClick={() => loadPastReading(reading)}
                               className="text-[10px] uppercase tracking-widest text-amber-500 hover:text-amber-300 transition-colors font-bold flex items-center gap-1"
                             >
                               Reprendre ce tirage <RefreshCcw size={10} />
                             </button>
                           </div>
                         </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
            
            <footer className="p-4 border-t border-stone-800 text-center bg-stone-950/50">
               <p className="text-[10px] text-stone-600 uppercase tracking-widest">
                Limite de conservation : {MAX_HISTORY} derniers tirages
               </p>
            </footer>
          </div>
        </div>
      )}

      <footer className="mt-auto py-8 text-stone-600 text-[10px] md:text-xs tracking-[0.2em] relative z-10 text-center uppercase font-cinzel">
        Consultation Spirituelle Numérique • Propulsé par Gemini 3 • Tirage 3 Cartes & Voix Interactive
      </footer>
    </div>
  );
};

export default App;
