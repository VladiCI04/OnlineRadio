// src/App.jsx
import { useState, useEffect } from 'react';
import { supabase } from './supabaseClient';
import { Auth } from './components/Auth';
import { Chat } from './components/Chat';
import { Player } from './components/Player';
import { Avatar } from './components/Avatar';
import { GreetingForm } from './components/GreetingForm';
import { DJApplicationForm } from './components/DJApplicationForm';
import { DJDashboard } from './components/DJDashboard';
import { AdminPanel } from './components/AdminPanel';
import { LogOut, Radio, Shield, Mic, MessageSquare, Bell, Users, Check } from 'lucide-react';

export default function App() {
  const [session, setSession] = useState(null);
  const [profile, setProfile] = useState(null);
  const [activeTab, setActiveTab] = useState('chat');
  const [globalVolume, setGlobalVolume] = useState(0.8);

  const [onlineUsers, setOnlineUsers] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [showNotifications, setShowNotifications] = useState(false);

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => setSession(session));

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session);
    });

    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!session?.user) {
      setProfile(null);
      return;
    }

    supabase
      .from('profiles')
      .select('*')
      .eq('id', session.user.id)
      .single()
      .then(({ data, error }) => {
        if (error) console.error('Грешка при зареждане на профил:', error);
        if (data) setProfile(data);
      });

    const profileChannel = supabase
      .channel(`profile_changes_${session.user.id}`)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'profiles',
          filter: `id=eq.${session.user.id}`,
        },
        (payload) => {
          setProfile(payload.new);
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(profileChannel);
    };
  }, [session]);

  useEffect(() => {
    if (!session?.user || !profile) return;

    const channel = supabase.channel('online-users-room', {
      config: { presence: { key: session.user.id } }
    });

    channel
      .on('presence', { event: 'sync' }, () => {
        const state = channel.presenceState();
        const users = [];
        for (const id in state) {
          if (state[id]?.[0]) {
            users.push(state[id][0]);
          }
        }
        setOnlineUsers(users);
      })
      .subscribe(async (status) => {
        if (status === 'SUBSCRIBED') {
          await channel.track({
            user_id: session.user.id,
            username: profile.username || 'Слушател',
            avatar_url: profile.avatar_url,
            role: profile.role || 'user'
          });
        }
      });

    return () => {
      supabase.removeChannel(channel);
    };
  }, [session, profile]);

  useEffect(() => {
    if (!session?.user) return;

    const pmChannel = supabase
      .channel('dm-notifications')
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'private_messages',
          filter: `receiver_id=eq.${session.user.id}`
        },
        (payload) => {
          const newMsg = payload.new;
          setNotifications((prev) => [newMsg, ...prev]);
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(pmChannel);
    };
  }, [session]);

  const updateAvatar = async (url) => {
    await supabase.from('profiles').update({ avatar_url: url }).eq('id', session.user.id);
    setProfile((prev) => ({ ...prev, avatar_url: url }));
  };

  const clearNotification = (indexToRemove) => {
    setNotifications((prev) => prev.filter((_, idx) => idx !== indexToRemove));
  };

  const handleSignOut = async () => {
    if (session?.user) {
      await supabase.from('radio_status').update({
        is_live: false,
        current_dj: 'Няма DJ',
        current_dj_id: null,
        updated_at: new Date()
      }).eq('id', 1).eq('current_dj_id', session.user.id);
    }
    await supabase.auth.signOut();
  };

  const role = profile?.role || 'user';
  const isAdmin = role === 'admin';
  const isDJ = role === 'dj' || isAdmin;

  return (
    <div className="flex flex-col min-h-screen lg:h-screen w-full overflow-x-hidden lg:overflow-hidden bg-slate-950 text-slate-100">
      {/* Компактен респонсив Header */}
      <header className="sticky top-0 lg:static shrink-0 border-b border-slate-800/80 bg-slate-900/95 backdrop-blur-md px-3 sm:px-6 py-2.5 z-30">
        <div className="w-full flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Radio className="text-indigo-500 animate-pulse shrink-0" size={22} />
            <h1 className="text-base sm:text-xl font-bold bg-gradient-to-r from-indigo-400 to-pink-500 bg-clip-text text-transparent truncate">
              OnlineRADIO
            </h1>
            {session && (
              <span className="hidden sm:inline-block text-[10px] uppercase tracking-wider px-2 py-0.5 rounded-full bg-indigo-500/20 text-indigo-400 font-bold border border-indigo-500/30 shrink-0">
                {role}
              </span>
            )}
          </div>

          {session && (
            <div className="flex items-center gap-1.5 sm:gap-3 shrink-0">
              <div className="hidden md:flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800/80 border border-slate-700/50 text-xs font-semibold text-emerald-400">
                <Users size={14} />
                <span>{onlineUsers.length} онлайн</span>
              </div>

              <div className="flex bg-slate-800/80 p-1 rounded-xl border border-slate-700/50">
                <button
                  onClick={() => setActiveTab('chat')}
                  className={`px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all ${
                    activeTab === 'chat' ? 'bg-indigo-600 text-white shadow-md' : 'text-slate-400 hover:text-white'
                  }`}
                  title="Чат"
                >
                  <MessageSquare size={15} /> <span className="hidden sm:inline">Чат</span>
                </button>

                {isDJ && (
                  <button
                    onClick={() => setActiveTab('dj')}
                    className={`px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all ${
                      activeTab === 'dj' ? 'bg-indigo-600 text-white shadow-md' : 'text-slate-400 hover:text-white'
                    }`}
                    title="DJ Панел"
                  >
                    <Mic size={15} /> <span className="hidden sm:inline">DJ Панел</span>
                  </button>
                )}

                {isAdmin && (
                  <button
                    onClick={() => setActiveTab('admin')}
                    className={`px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all ${
                      activeTab === 'admin' ? 'bg-indigo-600 text-white shadow-md' : 'text-slate-400 hover:text-white'
                    }`}
                    title="Админ"
                  >
                    <Shield size={15} /> <span className="hidden sm:inline">Админ</span>
                  </button>
                )}
              </div>

              <div className="relative">
                <button
                  onClick={() => setShowNotifications(!showNotifications)}
                  className="relative p-2 rounded-xl bg-slate-800/80 border border-slate-700/50 text-slate-300 hover:text-white hover:bg-slate-700/50 transition-all"
                  title="Известия"
                >
                  <Bell size={16} />
                  {notifications.length > 0 && (
                    <span className="absolute -top-1 -right-1 bg-pink-500 text-white text-[10px] font-bold w-4 h-4 rounded-full flex items-center justify-center animate-bounce shadow-lg shadow-pink-500/50">
                      {notifications.length}
                    </span>
                  )}
                </button>

                {showNotifications && (
                  <div className="absolute right-0 mt-2 w-72 sm:w-80 bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl z-50 p-3 space-y-2">
                    <div className="flex items-center justify-between pb-2 border-b border-slate-800">
                      <span className="text-xs font-bold text-white uppercase tracking-wider">Известия</span>
                      {notifications.length > 0 && (
                        <button
                          onClick={() => setNotifications([])}
                          className="text-[11px] text-indigo-400 hover:underline"
                        >
                          Изчисти всички
                        </button>
                      )}
                    </div>

                    <div className="max-h-60 overflow-y-auto space-y-2 custom-scrollbar">
                      {notifications.length === 0 ? (
                        <p className="text-xs text-slate-500 text-center py-4">Няма нови известия</p>
                      ) : (
                        notifications.map((notif, idx) => (
                          <div
                            key={idx}
                            onClick={() => {
                              setActiveTab('chat');
                              clearNotification(idx);
                              setShowNotifications(false);
                            }}
                            className="p-2.5 rounded-xl bg-slate-800/50 hover:bg-slate-800 border border-slate-700/30 cursor-pointer transition-all flex items-start justify-between gap-2"
                          >
                            <div className="overflow-hidden">
                              <p className="text-xs font-bold text-pink-400">{notif.sender_name || 'Лично съобщение'}</p>
                              <p className="text-xs text-slate-300 truncate">{notif.text || notif.message}</p>
                            </div>
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                clearNotification(idx);
                              }}
                              className="text-slate-500 hover:text-slate-300 p-1"
                            >
                              <Check size={14} />
                            </button>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </div>

              <button
                onClick={handleSignOut}
                className="text-slate-400 hover:text-red-400 p-2 rounded-xl hover:bg-slate-800 transition-all border border-transparent hover:border-slate-700"
                title="Изход"
              >
                <LogOut size={16} />
              </button>
            </div>
          )}
        </div>
      </header>

      {/* Основна зона: скролируема на телефон, фиксирана на десктоп */}
      <main className="flex-1 lg:min-h-0 w-full p-3 sm:p-4 lg:p-6 pb-32 lg:pb-6 overflow-y-auto lg:overflow-hidden">
        {!session ? (
          <div className="min-h-[70vh] lg:h-full flex items-center justify-center">
            <div className="w-full max-w-md">
              <Auth />
            </div>
          </div>
        ) : (
          <div className="lg:h-full w-full">
            {activeTab === 'chat' && (
              <div className="lg:h-full grid grid-cols-1 lg:grid-cols-12 gap-4 lg:gap-6">
                {/* Лява колона: Профил и Поздрав */}
                <div className="lg:col-span-4 xl:col-span-3 flex flex-col gap-4 lg:overflow-y-auto lg:max-h-full pr-0 lg:pr-1 custom-scrollbar lg:pb-24">
                  <div className="bg-slate-900/90 border border-slate-800 p-3.5 sm:p-4 rounded-2xl shadow-lg flex items-center justify-between gap-3 shrink-0">
                    <div className="flex items-center gap-3.5 min-w-0">
                      <Avatar url={profile?.avatar_url} userId={session.user.id} onUpload={updateAvatar} size={52} />
                      <div className="overflow-hidden">
                        <p className="text-[11px] text-slate-400 uppercase font-semibold">Влезли сте като</p>
                        <h4 className="font-bold text-white truncate text-base">{profile?.username || 'Слушател'}</h4>
                        <span className="inline-block sm:hidden mt-0.5 text-[10px] uppercase tracking-wider px-2 py-0.5 rounded-full bg-indigo-500/20 text-indigo-400 font-bold border border-indigo-500/30">
                          {role}
                        </span>
                      </div>
                    </div>
                    <div className="flex md:hidden items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800/80 border border-slate-700/50 text-[11px] font-semibold text-emerald-400 shrink-0">
                      <Users size={12} />
                      <span>{onlineUsers.length}</span>
                    </div>
                  </div>

                  <GreetingForm username={profile?.username || 'Слушател'} userId={session.user.id} />

                  {role === 'user' && (
                    <DJApplicationForm username={profile?.username || 'Слушател'} userId={session.user.id} />
                  )}
                </div>

                {/* Дясна колона: Чат */}
                <div className="lg:col-span-8 xl:col-span-9 h-[460px] sm:h-[520px] lg:h-full flex flex-col lg:pb-20">
                  <Chat 
                    currentUser={profile?.username || 'Слушател'} 
                    currentAvatar={profile?.avatar_url} 
                    globalVolume={globalVolume}
                    onlineUsers={onlineUsers}
                  />
                </div>
              </div>
            )}

            {activeTab === 'dj' && isDJ && (
              <div className="lg:h-full lg:overflow-y-auto pr-0 lg:pr-1 lg:pb-24 custom-scrollbar">
                <DJDashboard username={profile?.username || 'DJ'} userId={session.user.id} />
              </div>
            )}

            {activeTab === 'admin' && isAdmin && (
              <div className="lg:h-full lg:overflow-y-auto pr-0 lg:pr-1 lg:pb-24 custom-scrollbar">
                <AdminPanel />
              </div>
            )}
          </div>
        )}
      </main>

      {/* Плеър най-отдолу */}
      <footer className="shrink-0 z-30">
        <Player 
          userId={session?.user?.id}
          username={profile?.username || 'Слушател'} 
          isDJ={isDJ} 
          volume={globalVolume} 
          setVolume={setGlobalVolume} 
        />
      </footer>
    </div>
  );
}