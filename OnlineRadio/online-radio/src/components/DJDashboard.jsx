// src/components/DJDashboard.jsx
import { useEffect, useState, useRef } from 'react';
import { supabase } from '../supabaseClient';
import { PlaylistManager } from './PlaylistManager';
import { Radio, CheckCircle, User, Mic, MicOff, Sliders, Lock } from 'lucide-react';

function pcmToWavBase64(pcmData, sampleRate) {
  const buffer = new ArrayBuffer(44 + pcmData.length * 2);
  const view = new DataView(buffer);

  const writeString = (offset, str) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeString(0, 'RIFF');
  view.setUint32(4, 36 + pcmData.length * 2, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeString(36, 'data');
  view.setUint32(40, pcmData.length * 2, true);

  let offset = 44;
  for (let i = 0; i < pcmData.length; i++, offset += 2) {
    const s = Math.max(-1, Math.min(1, pcmData[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7FFF, true);
  }

  let binary = '';
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return 'data:audio/wav;base64,' + btoa(binary);
}

export function DJDashboard({ username, userId }) {
  const [greetings, setGreetings] = useState([]);
  const [isLive, setIsLive] = useState(false);
  const [currentDjName, setCurrentDjName] = useState('');
  const [currentDjId, setCurrentDjId] = useState(null);

  const [isMicOn, setIsMicOn] = useState(false);
  const [duckingLevel, setDuckingLevel] = useState(0.15);
  const [audioLevel, setAudioLevel] = useState(0);

  const mediaStreamRef = useRef(null);
  const audioContextRef = useRef(null);
  const voiceChannelRef = useRef(null);

  const isAnotherDjOnAir = isLive && currentDjId && currentDjId !== userId;
  const isAmIDjInAir = isLive && currentDjId === userId;

  // Референция за актуалния статус в ефир (за почистване при unmount/beforeunload)
  const isAmIDjInAirRef = useRef(isAmIDjInAir);
  useEffect(() => {
    isAmIDjInAirRef.current = isAmIDjInAir;
  }, [isAmIDjInAir]);

  // Автоматично освобождаване на ефира при затваряне на браузъра или смяна на таб/компонент
  useEffect(() => {
    const handleBeforeUnload = () => {
      if (isAmIDjInAirRef.current) {
        supabase.from('radio_status').update({
          is_live: false,
          current_dj: 'Няма DJ',
          current_dj_id: null,
          updated_at: new Date()
        }).eq('id', 1).eq('current_dj_id', userId);
      }
    };

    window.addEventListener('beforeunload', handleBeforeUnload);

    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
      if (isAmIDjInAirRef.current) {
        supabase.from('radio_status').update({
          is_live: false,
          current_dj: 'Няма DJ',
          current_dj_id: null,
          updated_at: new Date()
        }).eq('id', 1).eq('current_dj_id', userId);
      }
      stopMicrophone();
    };
  }, [userId]);

  useEffect(() => {
    const channel = supabase.channel('radio-live-broadcast');
    channel.subscribe();
    voiceChannelRef.current = channel;

    const fetchStatus = async () => {
      const { data } = await supabase.from('radio_status').select('*').eq('id', 1).single();
      if (data) {
        setIsLive(!!data.is_live);
        setCurrentDjName(data.current_dj || 'Няма DJ');
        setCurrentDjId(data.current_dj_id || null);
      }
    };
    fetchStatus();

    const statusChannel = supabase
      .channel('dj_status_realtime')
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'radio_status' }, (payload) => {
        if (payload.new) {
          setIsLive(!!payload.new.is_live);
          setCurrentDjName(payload.new.current_dj || 'Няма DJ');
          setCurrentDjId(payload.new.current_dj_id || null);
        }
      })
      .subscribe();

    supabase
      .from('greetings')
      .select('*')
      .eq('status', 'pending')
      .order('created_at', { ascending: false })
      .then(({ data }) => setGreetings(data || []));

    return () => {
      supabase.removeChannel(channel);
      supabase.removeChannel(statusChannel);
    };
  }, [userId]);

  useEffect(() => {
    if (isMicOn && voiceChannelRef.current) {
      voiceChannelRef.current.send({
        type: 'broadcast',
        event: 'mic-state',
        payload: { isMicActive: true, duckingLevel }
      });
    }
  }, [duckingLevel, isMicOn]);

  const toggleMicrophone = async () => {
    if (!isAmIDjInAir) return;

    if (!isMicOn) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        mediaStreamRef.current = stream;

        const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
        audioContextRef.current = audioCtx;

        const source = audioCtx.createMediaStreamSource(stream);
        const analyser = audioCtx.createAnalyser();
        analyser.fftSize = 64;

        const processor = audioCtx.createScriptProcessor(4096, 1, 1);
        let sampleBuffer = [];
        const targetSamples = audioCtx.sampleRate * 0.2;

        processor.onaudioprocess = (e) => {
          const inputData = e.inputBuffer.getChannelData(0);

          let sum = 0;
          for (let i = 0; i < inputData.length; i++) {
            sum += Math.abs(inputData[i]);
          }
          const avg = sum / inputData.length;
          setAudioLevel(Math.min(100, Math.round(avg * 350)));

          sampleBuffer.push(...inputData);

          if (sampleBuffer.length >= targetSamples) {
            const wavBase64 = pcmToWavBase64(sampleBuffer, audioCtx.sampleRate);
            sampleBuffer = [];

            if (voiceChannelRef.current) {
              voiceChannelRef.current.send({
                type: 'broadcast',
                event: 'voice-chunk',
                payload: { audio: wavBase64 }
              });
            }
          }
        };

        source.connect(analyser);
        analyser.connect(processor);
        processor.connect(audioCtx.destination);

        setIsMicOn(true);

        voiceChannelRef.current?.send({
          type: 'broadcast',
          event: 'mic-state',
          payload: { isMicActive: true, duckingLevel }
        });
      } catch (err) {
        alert('Грешка при достъп до микрофона: ' + err.message);
      }
    } else {
      stopMicrophone();
    }
  };

  const stopMicrophone = () => {
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => track.stop());
    }
    if (audioContextRef.current) {
      audioContextRef.current.close();
    }

    setIsMicOn(false);
    setAudioLevel(0);

    voiceChannelRef.current?.send({
      type: 'broadcast',
      event: 'mic-state',
      payload: { isMicActive: false, duckingLevel: 1.0 }
    });
  };

  const toggleLiveStatus = async () => {
    if (isAnotherDjOnAir) {
      alert(`В момента ${currentDjName} е в ефир! Изчакайте да излезе.`);
      return;
    }

    const nextStatus = !isAmIDjInAir;

    const { data: currentStatus } = await supabase.from('radio_status').select('*').eq('id', 1).single();
    let exactTime = currentStatus?.current_seek_time || 0;
    if (currentStatus?.is_playing && currentStatus?.updated_at) {
      const elapsed = (Date.now() - new Date(currentStatus.updated_at).getTime()) / 1000;
      exactTime += elapsed;
    }

    if (nextStatus) {
      await supabase.from('radio_status').update({
        is_live: true,
        current_dj: username,
        current_dj_id: userId,
        current_track_url: currentStatus?.current_track_url || '',
        current_track_title: currentStatus?.current_track_title || '',
        is_playing: true,
        current_seek_time: exactTime,
        updated_at: new Date()
      }).eq('id', 1);
    } else {
      await supabase.from('radio_status').update({
        is_live: false,
        current_dj: 'Няма DJ',
        current_dj_id: null,
        current_seek_time: exactTime,
        updated_at: new Date()
      }).eq('id', 1);

      stopMicrophone();
    }
  };

  const markAsRead = async (id) => {
    setGreetings((prev) => prev.filter((g) => g.id !== id));
    await supabase.from('greetings').update({ status: 'read' }).eq('id', id);
  };

  return (
    <div className="space-y-6">
      <div className="bg-slate-900 border border-slate-800 p-6 rounded-2xl flex items-center justify-between shadow-xl">
        <div>
          <h3 className="text-lg font-bold text-white flex items-center gap-2">
            <Radio className={isAmIDjInAir ? "text-emerald-400 animate-pulse" : "text-slate-500"} size={22} />
            DJ Ефирен Панел
          </h3>
          <p className="text-xs text-slate-400 mt-1">
            Текущо в ефир: <b className={isAmIDjInAir ? "text-emerald-400" : "text-indigo-400"}>{currentDjName}</b>
            {isAnotherDjOnAir && <span className="ml-2 text-red-400 font-semibold">(Заето)</span>}
          </p>
        </div>

        <button
          onClick={toggleLiveStatus}
          disabled={isAnotherDjOnAir}
          className={`px-5 py-2.5 rounded-xl font-bold transition-all flex items-center gap-2 ${
            isAnotherDjOnAir
              ? 'bg-slate-800 text-slate-500 cursor-not-allowed border border-slate-700'
              : isAmIDjInAir
              ? 'bg-red-600 hover:bg-red-500 text-white shadow-lg shadow-red-600/30'
              : 'bg-emerald-600 hover:bg-emerald-500 text-white shadow-lg shadow-emerald-600/30'
          }`}
        >
          {isAnotherDjOnAir && <Lock size={16} />}
          {isAnotherDjOnAir ? 'Ефирът е зает' : isAmIDjInAir ? 'Излез от Ефир' : 'Влез в Ефир (On Air)'}
        </button>
      </div>

      <div className={`bg-slate-900 border p-6 rounded-2xl shadow-2xl space-y-6 transition-all ${isAmIDjInAir ? 'border-indigo-500/50' : 'border-slate-800 opacity-60'}`}>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Sliders className="text-pink-500" size={22} />
            <h4 className="font-bold text-white text-base">Диджей Миксер & Микрофон</h4>
          </div>
          {isMicOn && (
            <span className="px-3 py-1 rounded-full bg-red-500/20 text-red-400 text-xs font-bold border border-red-500/30 animate-pulse">
              МИКРОФОНЪТ ПРЕДАВА НА ЖИВО
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
          <div className="md:col-span-4 flex flex-col items-center justify-center p-4 bg-slate-950/60 rounded-xl border border-slate-800">
            <button
              onClick={toggleMicrophone}
              disabled={!isAmIDjInAir}
              className={`w-24 h-24 rounded-full flex flex-col items-center justify-center gap-1 transition-all ${
                !isAmIDjInAir
                  ? 'bg-slate-800 text-slate-600 cursor-not-allowed'
                  : isMicOn
                  ? 'bg-red-600 text-white ring-4 ring-red-500/40 animate-pulse scale-105'
                  : 'bg-indigo-600 hover:bg-indigo-500 text-white'
              }`}
            >
              {isMicOn ? <Mic size={32} /> : <MicOff size={32} />}
              <span className="text-[11px] font-bold uppercase">{isMicOn ? 'Говориш' : 'Микрофон'}</span>
            </button>
          </div>

          <div className="md:col-span-8 space-y-4 bg-slate-950/40 p-4 rounded-xl border border-slate-800">
            <div>
              <div className="flex justify-between text-xs font-semibold text-slate-400 mb-1">
                <span>Ниво на гласа (VU Meter)</span>
                <span className="text-emerald-400">{audioLevel}%</span>
              </div>
              <div className="w-full bg-slate-800 h-3 rounded-full overflow-hidden">
                <div className="h-full bg-emerald-500 transition-all duration-75" style={{ width: `${audioLevel}%` }} />
              </div>
            </div>

            <div>
              <div className="flex justify-between text-xs font-semibold text-slate-300 mb-1">
                <span>Заглушаване на музиката при говор</span>
                <span className="text-pink-400 font-bold">{Math.round((1 - duckingLevel) * 100)}% намаляване</span>
              </div>
              <input
                type="range"
                min="0.05"
                max="0.5"
                step="0.05"
                value={duckingLevel}
                onChange={(e) => setDuckingLevel(parseFloat(e.target.value))}
                disabled={!isAmIDjInAir}
                className="w-full accent-pink-500 bg-slate-800 h-2 rounded-lg cursor-pointer disabled:cursor-not-allowed"
              />
            </div>
          </div>
        </div>
      </div>

      <PlaylistManager userId={userId} isAmIDjInAir={isAmIDjInAir} />

      <div className="bg-slate-900 border border-slate-800 p-6 rounded-2xl shadow-xl">
        <h4 className="font-bold text-white mb-4">Входящи Поздрави ({greetings.length} нови)</h4>
        <div className="space-y-3 max-h-[300px] overflow-y-auto custom-scrollbar">
          {greetings.length === 0 && <p className="text-xs text-slate-500 py-2">Няма нови чакащи поздрави.</p>}
          {greetings.map((g) => (
            <div key={g.id} className="p-4 rounded-xl border bg-indigo-950/40 border-indigo-500/30 flex items-start justify-between">
              <div>
                <span className="font-semibold text-sm text-white">{g.sender_name || 'Анонимен'}</span>
                <p className="text-sm text-slate-300 mt-2">{g.message}</p>
              </div>
              <button onClick={() => markAsRead(g.id)} className="text-slate-400 hover:text-emerald-400">
                <CheckCircle size={20} />
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}