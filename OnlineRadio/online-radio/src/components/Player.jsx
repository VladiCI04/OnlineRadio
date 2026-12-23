// src/components/Player.jsx
import { useEffect, useState, useRef } from 'react';
import { supabase } from '../supabaseClient';
import { Play, Pause, SkipForward, SkipBack, Volume2, VolumeX, Mic } from 'lucide-react';

export function Player({ volume = 0.8, setVolume, userId, username, isDJ }) {
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentSong, setCurrentSong] = useState(null);
  const [currentDjId, setCurrentDjId] = useState(null);
  const [currentDjName, setCurrentDjName] = useState('');
  const [isMuted, setIsMuted] = useState(false);
  const [isMicActive, setIsMicActive] = useState(false);
  const [duckingLevel, setDuckingLevel] = useState(1.0);

  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);

  const audioRef = useRef(new Audio());
  const channelRef = useRef(null);
  const currentSongRef = useRef(currentSong);
  const isTransitioningRef = useRef(false);
  const isPlayingRef = useRef(isPlaying);
  const currentDjIdRef = useRef(currentDjId);
  const voiceContextRef = useRef(null);

  useEffect(() => {
    currentSongRef.current = currentSong;
  }, [currentSong]);

  useEffect(() => {
    isPlayingRef.current = isPlaying;
  }, [isPlaying]);

  useEffect(() => {
    currentDjIdRef.current = currentDjId;
  }, [currentDjId]);

  const isAmIDjInAir = Boolean(
    isDJ && currentDjId && userId && currentDjId === userId
  );

  const isAmIDjRef = useRef(isAmIDjInAir);
  useEffect(() => {
    isAmIDjRef.current = isAmIDjInAir;
  }, [isAmIDjInAir]);

  // Помощна функция за безопасно изпращане само при активен WebSocket канал
  const safeBroadcast = (event, payload) => {
    if (channelRef.current && channelRef.current.state === 'joined') {
      channelRef.current.send({
        type: 'broadcast',
        event,
        payload,
      });
    }
  };

  // Помощна функция за безопасно стартиране (заобикаля autoplay забраната на браузърите чрез muted fallback)
  const safePlayAudio = (audioElement) => {
    audioElement.play().then(() => {
      setIsPlaying(true);
      isPlayingRef.current = true;
    }).catch((err) => {
      console.warn("Автоматичното пускане е блокирано от браузъра. Стартиране в заглушен режим:", err);
      audioElement.muted = true;
      setIsMuted(true);
      audioElement.play().then(() => {
        setIsPlaying(true);
        isPlayingRef.current = true;
      }).catch(e => console.error("Грешка при заглушен автостарт:", e));
    });
  };

  const playVoiceChunk = async (base64Audio) => {
    try {
      if (!voiceContextRef.current) {
        voiceContextRef.current = new (window.AudioContext || window.webkitAudioContext)();
      }
      const ctx = voiceContextRef.current;
      if (ctx.state === 'suspended') await ctx.resume();

      const response = await fetch(base64Audio);
      const arrayBuffer = await response.arrayBuffer();
      const audioBuffer = await ctx.decodeAudioData(arrayBuffer);

      const source = ctx.createBufferSource();
      source.buffer = audioBuffer;
      source.connect(ctx.destination);
      source.start(0);
    } catch (err) {
      console.error('Грешка при гласовия поток:', err);
    }
  };

  const calculateExactSeekTime = (statusData) => {
    if (!statusData.current_seek_time && !statusData.updated_at) return 0;
    if (!statusData.is_playing) return statusData.current_seek_time || 0;

    const lastUpdated = new Date(statusData.updated_at).getTime();
    const now = Date.now();
    const elapsedSeconds = (now - lastUpdated) / 1000;
    return (statusData.current_seek_time || 0) + elapsedSeconds;
  };

  useEffect(() => {
    const channel = supabase.channel('radio-player-sync');

    channel
      .on('broadcast', { event: 'player-sync' }, (payload) => {
        if (!isAmIDjRef.current && payload.payload) {
          handleSlaveSync(payload.payload);
        }
      })
      .subscribe();

    channelRef.current = channel;

    const voiceChannel = supabase.channel('radio-live-broadcast');
    voiceChannel
      .on('broadcast', { event: 'voice-chunk' }, (payload) => {
        if (!isAmIDjRef.current && payload.payload?.audio) {
          playVoiceChunk(payload.payload.audio);
        }
      })
      .on('broadcast', { event: 'mic-state' }, (payload) => {
        setIsMicActive(payload.payload.isMicActive);
        setDuckingLevel(payload.payload.isMicActive ? payload.payload.duckingLevel : 1.0);
      })
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
      supabase.removeChannel(voiceChannel);
    };
  }, []);

  useEffect(() => {
    const fetchStatusAndPlay = async () => {
      const { data: status } = await supabase.from('radio_status').select('*').eq('id', 1).single();
      if (!status) return;

      setCurrentDjId(status.current_dj_id || null);
      setCurrentDjName(status.current_dj || '');

      let trackUrl = status.current_track_url;
      let trackTitle = status.current_track_title;
      let calculatedSeek = calculateExactSeekTime(status);

      if (!trackUrl) {
        const { data: playlist } = await supabase.from('playlist').select('*').order('created_at', { ascending: true }).limit(1);
        if (playlist && playlist.length > 0) {
          trackUrl = playlist[0].url;
          trackTitle = playlist[0].title;
          calculatedSeek = 0;
        }
      }

      if (trackUrl) {
        setCurrentSong({ title: trackTitle, url: trackUrl });
        const audio = audioRef.current;
        audio.src = trackUrl;

        const startPlayback = () => {
          if (calculatedSeek < (audio.duration || Infinity)) {
            audio.currentTime = calculatedSeek;
          } else {
            audio.currentTime = 0;
          }

          if (status.is_playing || !status.current_dj_id) {
            safePlayAudio(audio);
          }
        };

        if (audio.readyState >= 1) startPlayback();
        else audio.addEventListener('loadedmetadata', startPlayback, { once: true });
      }
    };

    fetchStatusAndPlay();

    const statusChannel = supabase
      .channel('player_dj_status')
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'radio_status' }, (payload) => {
        if (payload.new) {
          setCurrentDjId(payload.new.current_dj_id || null);
          setCurrentDjName(payload.new.current_dj || '');

          if (!isAmIDjRef.current) {
            const nextPlayingState = !!payload.new.is_playing;

            if (payload.new.current_track_url) {
              const isNewTrack = currentSongRef.current?.url !== payload.new.current_track_url;
              setCurrentSong({ title: payload.new.current_track_title, url: payload.new.current_track_url });

              const targetTime = calculateExactSeekTime(payload.new);

              if (isNewTrack) {
                audioRef.current.pause();
                audioRef.current.src = payload.new.current_track_url;
                
                const onLoaded = () => {
                  audioRef.current.currentTime = targetTime;
                  if (nextPlayingState || !payload.new.current_dj_id) {
                    safePlayAudio(audioRef.current);
                  }
                };
                audioRef.current.addEventListener('loadedmetadata', onLoaded, { once: true });
              } else {
                if (Math.abs(audioRef.current.currentTime - targetTime) > 2) {
                  audioRef.current.currentTime = targetTime;
                }
                if (nextPlayingState && audioRef.current.paused) {
                  safePlayAudio(audioRef.current);
                } else if (!nextPlayingState && !audioRef.current.paused) {
                  audioRef.current.pause();
                  setIsPlaying(false);
                }
              }
            }
          }
        }
      })
      .subscribe();

    return () => supabase.removeChannel(statusChannel);
  }, []);

  const handleNextTrack = async () => {
    if (!isAmIDjInAir) return;

    try {
      const { data: playlist } = await supabase.from('playlist').select('*').order('created_at', { ascending: true });
      if (!playlist || playlist.length === 0) return;

      const activeUrl = currentSongRef.current?.url;
      const currentIndex = playlist.findIndex((t) => t.url === activeUrl);
      const nextIndex = currentIndex !== -1 ? (currentIndex + 1) % playlist.length : 0;
      const nextTrack = playlist[nextIndex];

      if (nextTrack) {
        const audio = audioRef.current;
        audio.pause();
        audio.currentTime = 0;

        setCurrentSong({ title: nextTrack.title, url: nextTrack.url });
        audio.src = nextTrack.url;
        safePlayAudio(audio);

        safeBroadcast('player-sync', {
          url: nextTrack.url,
          title: nextTrack.title,
          currentTime: 0,
          isPlaying: true,
        });

        await supabase.from('radio_status').update({
          current_track_url: nextTrack.url,
          current_track_title: nextTrack.title,
          is_playing: true,
          current_seek_time: 0,
          updated_at: new Date()
        }).eq('id', 1);
      }
    } catch (err) {
      console.error('Грешка при ръчна смяна на песен:', err);
    }
  };

  const handlePrevTrack = async () => {
    if (!isAmIDjInAir) return;

    try {
      const { data: playlist } = await supabase.from('playlist').select('*').order('created_at', { ascending: true });
      if (!playlist || playlist.length === 0) return;

      const activeUrl = currentSongRef.current?.url;
      const currentIndex = playlist.findIndex((t) => t.url === activeUrl);
      const prevIndex = currentIndex > 0 ? currentIndex - 1 : playlist.length - 1;
      const prevTrack = playlist[prevIndex];

      if (prevTrack) {
        const audio = audioRef.current;
        audio.pause();
        audio.currentTime = 0;

        setCurrentSong({ title: prevTrack.title, url: prevTrack.url });
        audio.src = prevTrack.url;
        safePlayAudio(audio);

        safeBroadcast('player-sync', {
          url: prevTrack.url,
          title: prevTrack.title,
          currentTime: 0,
          isPlaying: true,
        });

        await supabase.from('radio_status').update({
          current_track_url: prevTrack.url,
          current_track_title: prevTrack.title,
          is_playing: true,
          current_seek_time: 0,
          updated_at: new Date()
        }).eq('id', 1);
      }
    } catch (err) {
      console.error('Грешка при връщане на песен:', err);
    }
  };

  useEffect(() => {
    const audio = audioRef.current;
    const handleEnded = async () => {
      if (isTransitioningRef.current) return;
      if (currentDjIdRef.current && !isAmIDjInAir) return;
      isTransitioningRef.current = true;

      try {
        await handleNextTrack();
      } finally {
        setTimeout(() => { isTransitioningRef.current = false; }, 1200);
      }
    };

    audio.addEventListener('ended', handleEnded);
    return () => audio.removeEventListener('ended', handleEnded);
  }, [isAmIDjInAir]);

  useEffect(() => {
    if (!isAmIDjInAir) return;
    const interval = setInterval(() => {
      if (audioRef.current.src && !isTransitioningRef.current) {
        safeBroadcast('player-sync', {
          url: currentSongRef.current?.url || audioRef.current.src,
          title: currentSongRef.current?.title || '',
          currentTime: audioRef.current.currentTime,
          isPlaying: isPlayingRef.current && !audioRef.current.paused,
        });
      }
    }, 1000);
    return () => clearInterval(interval);
  }, [isAmIDjInAir]);

  const handleSlaveSync = (data) => {
    setIsPlaying(data.isPlaying);
    isPlayingRef.current = data.isPlaying;
    setCurrentSong({ title: data.title, url: data.url });

    const audio = audioRef.current;
    if (data.url && currentSongRef.current?.url !== data.url) {
      audio.pause();
      audio.src = data.url;
      audio.load();
      const onCanPlay = () => {
        audio.currentTime = data.currentTime;
        if (data.isPlaying) safePlayAudio(audio);
        audio.removeEventListener('canplay', onCanPlay);
      };
      audio.addEventListener('canplay', onCanPlay);
      return;
    }

    if (data.isPlaying) {
      if (audio.paused) safePlayAudio(audio);
      if (Math.abs(audio.currentTime - data.currentTime) > 1.5) {
        audio.currentTime = data.currentTime;
      }
    } else {
      if (!audio.paused) audio.pause();
    }
  };

  const handleMainButtonClick = async (e) => {
    if (e) e.stopPropagation();

    if (isAmIDjInAir) {
      const nextState = !isPlaying;
      setIsPlaying(nextState);
      isPlayingRef.current = nextState;

      if (nextState) safePlayAudio(audioRef.current);
      else audioRef.current.pause();

      safeBroadcast('player-sync', {
        url: currentSong?.url,
        title: currentSong?.title,
        currentTime: audioRef.current.currentTime,
        isPlaying: nextState,
      });

      await supabase.from('radio_status').update({
        is_playing: nextState,
        current_seek_time: audioRef.current.currentTime,
        updated_at: new Date()
      }).eq('id', 1);
    } else {
      if (audioRef.current.paused) {
        audioRef.current.muted = false;
        safePlayAudio(audioRef.current);
        setIsMuted(false);
      } else {
        setIsMuted(!isMuted);
      }
    }
  };

  const handleSeek = async (e) => {
    if (e) e.stopPropagation();
    if (!isAmIDjInAir) return;

    const newTime = parseFloat(e.target.value);
    audioRef.current.currentTime = newTime;
    setCurrentTime(newTime);

    safeBroadcast('player-sync', {
      url: currentSong?.url,
      title: currentSong?.title,
      currentTime: newTime,
      isPlaying: isPlayingRef.current,
    });

    await supabase.from('radio_status').update({
      current_seek_time: newTime,
      updated_at: new Date()
    }).eq('id', 1);
  };

  useEffect(() => {
    const audio = audioRef.current;
    const updateProgress = () => {
      setCurrentTime(audio.currentTime || 0);
      setDuration(audio.duration || 0);
    };

    audio.addEventListener('timeupdate', updateProgress);
    audio.addEventListener('loadedmetadata', updateProgress);

    return () => {
      audio.removeEventListener('timeupdate', updateProgress);
      audio.removeEventListener('loadedmetadata', updateProgress);
    };
  }, []);

  useEffect(() => {
    if (!audioRef.current) return;
    audioRef.current.muted = isMuted;
    audioRef.current.volume = volume * duckingLevel;
  }, [volume, isMuted, duckingLevel]);

  const formatTime = (time) => {
    if (isNaN(time)) return '0:00';
    const mins = Math.floor(time / 60);
    const secs = Math.floor(time % 60);
    return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
  };

  return (
    <div className="fixed bottom-0 left-0 right-0 bg-slate-900/95 backdrop-blur-md border-t border-slate-800 px-3 sm:px-4 py-2.5 sm:py-3 z-50 flex items-center justify-between gap-2 sm:gap-4">
      <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1 md:flex-initial md:min-w-[220px]">
        {isAmIDjInAir && (
          <button onClick={handlePrevTrack} className="text-slate-400 hover:text-white shrink-0 p-1" title="Предишна песен">
            <SkipBack size={18} />
          </button>
        )}

        <button
          onClick={handleMainButtonClick}
          className="w-10 h-10 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white shadow-lg shadow-indigo-600/30 flex items-center justify-center transition-all cursor-pointer shrink-0"
          title={isAmIDjInAir ? "Пусни / Пауза" : isMuted ? "Включи звука" : "Спри звука"}
        >
          {isMicActive ? (
            <Mic className="animate-pulse text-red-300" size={20} />
          ) : isAmIDjInAir ? (
            isPlaying ? <Pause size={20} /> : <Play size={20} className="ml-0.5" />
          ) : isMuted ? (
            <VolumeX size={20} className="text-red-400" />
          ) : (
            <Volume2 size={20} />
          )}
        </button>

        {isAmIDjInAir && (
          <button onClick={handleNextTrack} className="text-slate-400 hover:text-white shrink-0 p-1" title="Следваща песен">
            <SkipForward size={18} />
          </button>
        )}

        <div className="min-w-0 flex-1">
          <h5 className="text-xs font-bold text-white truncate">
            {isMicActive ? 'DJ говорит в ефир...' : currentSong?.title || 'Зареждане на радиото...'}
          </h5>
          <p className="text-[10px] text-slate-400 truncate">
            {isMicActive ? 'Музиката е заглушена' : currentDjName && currentDjName !== 'Няма DJ' ? `DJ в ефир: ${currentDjName}` : 'Ефир на живо (Auto-Radio)'}
          </p>
        </div>
      </div>

      <div className="flex-1 max-w-md hidden md:flex items-center gap-2">
        <span className="text-[10px] text-slate-400 w-8 text-right">{formatTime(currentTime)}</span>
        <input
          type="range"
          min="0"
          max={duration || 100}
          value={currentTime}
          onChange={handleSeek}
          disabled={!isAmIDjInAir}
          className={`w-full accent-indigo-500 bg-slate-800 h-1.5 rounded-lg ${
            isAmIDjInAir ? 'cursor-pointer' : 'cursor-not-allowed opacity-80'
          }`}
        />
        <span className="text-[10px] text-slate-400 w-8">{formatTime(duration)}</span>
      </div>

      <div className="flex items-center gap-2 sm:gap-4 shrink-0">
        <button onClick={() => setIsMuted(!isMuted)} className="text-slate-400 hover:text-white p-1">
          {isMuted ? <VolumeX size={18} /> : <Volume2 size={18} />}
        </button>
        <input
          type="range"
          min="0"
          max="1"
          step="0.01"
          value={isMuted ? 0 : volume}
          onChange={(e) => setVolume(parseFloat(e.target.value))}
          className="w-20 sm:w-24 accent-indigo-500 bg-slate-800 h-1.5 rounded-lg cursor-pointer hidden sm:block"
        />
      </div>
    </div>
  );
}