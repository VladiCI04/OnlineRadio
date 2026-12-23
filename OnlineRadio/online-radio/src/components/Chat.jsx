import { useEffect, useState } from 'react';
import { supabase } from '../supabaseClient';
import { Send, User, MessageSquare, Lock, ArrowLeft } from 'lucide-react';

export function Chat({ currentUser, currentAvatar, globalVolume, onlineUsers = [] }) {
  const [activeTab, setActiveTab] = useState('global'); // 'global' или 'private'
  const [globalMessages, setGlobalMessages] = useState([]);
  const [privateMessages, setPrivateMessages] = useState([]);
  const [text, setText] = useState('');
  
  const [myUserId, setMyUserId] = useState(null);
  const [usersList, setUsersList] = useState([]);
  const [selectedUser, setSelectedUser] = useState(null); // Потребителят, с когото чатим на лично

  // 1. Вземане на ID на текущия потребител
  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => {
      if (data?.user) setMyUserId(data.user.id);
    });
  }, []);

  // 2. Зареждане и абонамент за ОБЩИЯ чат
  useEffect(() => {
    supabase.from('messages').select('*').order('created_at', { ascending: true })
      .then(({ data }) => setGlobalMessages(data || []));

    const channel = supabase
      .channel('global_chat_room')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' }, payload => {
        setGlobalMessages((prev) => [...prev, payload.new]);
      })
      .subscribe();

    return () => { supabase.removeChannel(channel); };
  }, []);

  // 3. Зареждане на списъка с всички регистрирани потребители за ЛИЧНИЯ чат
  useEffect(() => {
    if (activeTab === 'private') {
      supabase.from('profiles').select('id, username, avatar_url, role').then(({ data }) => {
        // Премахваме себе си от списъка
        setUsersList((data || []).filter(u => u.id !== myUserId));
      });
    }
  }, [activeTab, myUserId]);

  // 4. Зареждане и абонамент за ЛИЧНИ съобщения с избрания потребител
  useEffect(() => {
    if (!selectedUser || !myUserId) return;

    const targetUserId = selectedUser.id || selectedUser.user_id;

    // Вземаме съобщенията между мен и избрания потребител
    const fetchPrivateMessages = async () => {
      const { data } = await supabase
        .from('private_messages')
        .select('*')
        .or(`and(sender_id.eq.${myUserId},receiver_id.eq.${targetUserId}),and(sender_id.eq.${targetUserId},receiver_id.eq.${myUserId})`)
        .order('created_at', { ascending: true });

      setPrivateMessages(data || []);
    };

    fetchPrivateMessages();

    const channel = supabase
      .channel(`private_${myUserId}_${targetUserId}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'private_messages' }, payload => {
        const msg = payload.new;
        if (
          (msg.sender_id === myUserId && msg.receiver_id === targetUserId) ||
          (msg.sender_id === targetUserId && msg.receiver_id === myUserId)
        ) {
          setPrivateMessages((prev) => [...prev, msg]);
        }
      })
      .subscribe();

    return () => { supabase.removeChannel(channel); };
  }, [selectedUser, myUserId]);

  // Изпращане на съобщение (общо или лично)
  const sendMessage = async (e) => {
    e.preventDefault();
    if (!text.trim()) return;

    if (activeTab === 'global') {
      await supabase.from('messages').insert([
        { 
          username: currentUser, 
          text: text, 
          avatar_url: currentAvatar || null 
        }
      ]);
    } else if (activeTab === 'private' && selectedUser && myUserId) {
      const targetUserId = selectedUser.id || selectedUser.user_id;
      await supabase.from('private_messages').insert([
        {
          sender_id: myUserId,
          receiver_id: targetUserId,
          sender_name: currentUser,
          sender_avatar: currentAvatar || null,
          text: text
        }
      ]);
    }

    setText('');
  };

  // Бързо отваряне на личен чат при клик на име от общия чат
  const openPrivateWithUserByName = async (username) => {
    if (username === currentUser) return; // Не чатим със себе си
    const { data } = await supabase.from('profiles').select('*').eq('username', username).single();
    if (data) {
      setSelectedUser(data);
      setActiveTab('private');
    }
  };

  // Проверка дали потребител е онлайн в реално време
  const isUserOnline = (userId) => {
    return onlineUsers.some(u => (u.user_id === userId || u.id === userId));
  };

  return (
    <div className="bg-slate-900 border border-slate-800 rounded-2xl flex flex-col h-full shadow-xl overflow-hidden">
      {/* Шапка с Табове */}
      <div className="p-3 border-b border-slate-800 flex items-center justify-between bg-slate-950/40">
        <div className="flex bg-slate-800 p-1 rounded-xl border border-slate-700">
          <button
            onClick={() => setActiveTab('global')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all ${
              activeTab === 'global' ? 'bg-indigo-600 text-white shadow-md' : 'text-slate-400 hover:text-white'
            }`}
          >
            <MessageSquare size={14} /> Общ чат
          </button>
          <button
            onClick={() => setActiveTab('private')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all ${
              activeTab === 'private' ? 'bg-indigo-600 text-white shadow-md' : 'text-slate-400 hover:text-white'
            }`}
          >
            <Lock size={14} /> На лично
          </button>
        </div>

        <span className="text-[11px] text-slate-400">
          {activeTab === 'global' ? `${globalMessages.length} съобщения` : selectedUser ? selectedUser.username : 'Избери човек'}
        </span>
      </div>

      {/* СЪДЪРЖАНИЕ НА ОБЩИЯ ЧАТ */}
      {activeTab === 'global' && (
        <div className="flex-1 overflow-y-auto p-4 space-y-4 custom-scrollbar">
          {globalMessages.map((msg) => (
            <div key={msg.id} className="flex items-start gap-3">
              <div 
                className="cursor-pointer hover:opacity-80 transition-opacity shrink-0"
                onClick={() => openPrivateWithUserByName(msg.username)}
                title="Кликни за личен чат"
              >
                {msg.avatar_url ? (
                  <img src={msg.avatar_url} alt="" className="w-8 h-8 rounded-full object-cover border border-slate-700" />
                ) : (
                  <div className="w-8 h-8 rounded-full bg-slate-800 flex items-center justify-center text-slate-400 border border-slate-700">
                    <User size={16} />
                  </div>
                )}
              </div>
              <div>
                <div className="flex items-baseline gap-2">
                  <span 
                    onClick={() => openPrivateWithUserByName(msg.username)}
                    className="text-xs font-semibold text-indigo-400 cursor-pointer hover:underline"
                  >
                    {msg.username}
                  </span>
                  <span className="text-[10px] text-slate-500">
                    {new Date(msg.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </span>
                </div>
                <p className="text-sm text-slate-200 bg-slate-800/60 rounded-xl px-3 py-1.5 mt-1 inline-block border border-slate-800">
                  {msg.text}
                </p>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* СЪДЪРЖАНИЕ НА ЛИЧНИЯ ЧАТ */}
      {activeTab === 'private' && (
        <div className="flex-1 flex flex-col overflow-hidden">
          {!selectedUser ? (
            /* Списък с потребители за избор */
            <div className="flex-1 overflow-y-auto p-3 space-y-2 custom-scrollbar">
              <p className="text-xs text-slate-400 font-semibold px-1">Избери потребител за личен разговор:</p>
              
              {usersList.map((u) => {
                const online = isUserOnline(u.id);
                return (
                  <div
                    key={u.id}
                    onClick={() => setSelectedUser(u)}
                    className="p-3 rounded-xl bg-slate-800/40 hover:bg-slate-800 border border-slate-800/80 flex items-center justify-between cursor-pointer transition-all"
                  >
                    <div className="flex items-center gap-3">
                      <div className="relative shrink-0">
                        {u.avatar_url ? (
                          <img
                            src={u.avatar_url}
                            alt=""
                            className="w-9 h-9 rounded-full object-cover border border-slate-700"
                          />
                        ) : (
                          <div className="w-9 h-9 rounded-full bg-slate-700 flex items-center justify-center font-bold text-white text-sm">
                            {u.username?.[0]?.toUpperCase() || 'U'}
                          </div>
                        )}
                        <span
                          className={`absolute bottom-0 right-0 w-3 h-3 rounded-full border-2 border-slate-900 ${
                            online ? 'bg-emerald-500' : 'bg-slate-500'
                          }`}
                        />
                      </div>
                      <div>
                        <h5 className="text-xs font-bold text-white">{u.username || 'Анонимен'}</h5>
                        <span className="text-[10px] text-slate-400 uppercase font-semibold">{u.role || 'user'}</span>
                      </div>
                    </div>

                    <span className={`text-[11px] font-medium px-2 py-0.5 rounded-full ${
                      online ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20' : 'text-slate-500'
                    }`}>
                      {online ? 'онлайн' : 'офлайн'}
                    </span>
                  </div>
                );
              })}
            </div>
          ) : (
            /* Активен разговор с избран потребител */
            <div className="flex-1 flex flex-col overflow-hidden">
              <div className="bg-slate-800/50 px-3 py-2 border-b border-slate-800 flex items-center gap-2">
                <button 
                  onClick={() => setSelectedUser(null)}
                  className="p-1 text-slate-400 hover:text-white rounded-lg bg-slate-800"
                >
                  <ArrowLeft size={16} />
                </button>
                {selectedUser.avatar_url ? (
                  <img
                    src={selectedUser.avatar_url}
                    alt=""
                    className="w-6 h-6 rounded-full object-cover"
                  />
                ) : (
                  <div className="w-6 h-6 rounded-full bg-slate-700 flex items-center justify-center text-[10px] font-bold text-white">
                    {selectedUser.username?.[0]?.toUpperCase()}
                  </div>
                )}
                <span className="text-xs font-bold text-white">{selectedUser.username}</span>
              </div>

              <div className="flex-1 overflow-y-auto p-4 space-y-3 custom-scrollbar">
                {privateMessages.map((msg) => {
                  const isMe = msg.sender_id === myUserId;
                  return (
                    <div key={msg.id} className={`flex flex-col ${isMe ? 'items-end' : 'items-start'}`}>
                      <div className={`max-w-[80%] rounded-xl px-3 py-1.5 text-sm ${
                        isMe ? 'bg-indigo-600 text-white' : 'bg-slate-800 text-slate-200 border border-slate-700'
                      }`}>
                        {msg.text}
                      </div>
                      <span className="text-[9px] text-slate-500 mt-0.5">
                        {new Date(msg.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Входна форма за пишещия */}
      {(activeTab === 'global' || (activeTab === 'private' && selectedUser)) && (
        <form onSubmit={sendMessage} className="p-3 border-t border-slate-800 flex gap-2 bg-slate-900">
          <input
            type="text"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={activeTab === 'global' ? "Напиши нещо в общия чат..." : `Напиши лично съобщение до ${selectedUser?.username}...`}
            className="flex-1 bg-slate-800 border border-slate-700 rounded-xl px-4 py-2 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500"
          />
          <button
            type="submit"
            className="bg-indigo-600 hover:bg-indigo-500 text-white p-2.5 rounded-xl shadow-md transition-all"
          >
            <Send size={18} />
          </button>
        </form>
      )}
    </div>
  );
}