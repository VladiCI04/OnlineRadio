// src/components/AdminPanel.jsx
import { useEffect, useState } from 'react';
import { supabase } from '../supabaseClient';
import { Shield, Mic, Check, X, UserCheck, Trash2, Radio } from 'lucide-react';

export function AdminPanel() {
  const [activeTab, setActiveTab] = useState('apps'); // 'apps', 'users'
  const [applications, setApplications] = useState([]);
  const [users, setUsers] = useState([]);
  const [onlineUserIds, setOnlineUserIds] = useState(new Set());

  useEffect(() => {
    fetchApplications();
    fetchUsers();

    // Следене на Онлайн Потребители чрез Supabase Presence
    const room = supabase.channel('online_presence');

    room
      .on('presence', { event: 'sync' }, () => {
        const state = room.presenceState();
        const onlineIds = new Set();
        Object.values(state).forEach((presences) => {
          presences.forEach((p) => {
            if (p.user_id) onlineIds.add(p.user_id);
          });
        });
        setOnlineUserIds(onlineIds);
      })
      .subscribe(async (status) => {
        if (status === 'SUBSCRIBED') {
          const { data: { user } } = await supabase.auth.getUser();
          if (user) {
            await room.track({ user_id: user.id });
          }
        }
      });

    return () => {
      supabase.removeChannel(room);
    };
  }, []);

  const fetchApplications = async () => {
    const { data } = await supabase
      .from('dj_applications')
      .select('*')
      .order('created_at', { ascending: false });
    setApplications(data || []);
  };

  const fetchUsers = async () => {
    const { data } = await supabase
      .from('profiles')
      .select('*')
      .order('created_at', { ascending: false });
    setUsers(data || []);
  };

  // 1. Одобрение на DJ Кандидатура
  const approveDJ = async (app) => {
    // 1. Променяме ролята в profiles на 'dj'
    await supabase
      .from('profiles')
      .update({ role: 'dj' })
      .eq('id', app.user_id);

    // 2. Премахваме молбата след одобрение
    await supabase
      .from('dj_applications')
      .delete()
      .eq('id', app.id);

    fetchApplications();
    fetchUsers();
  };

  // 2. Отхвърляне/Изтриване на Кандидатура
  const rejectApplication = async (appId) => {
    await supabase.from('dj_applications').delete().eq('id', appId);
    fetchApplications();
  };

  // 3. Директна смяна на роля от списъка с потребители
  const updateUserRole = async (userId, newRole) => {
    await supabase.from('profiles').update({ role: newRole }).eq('id', userId);
    fetchUsers();
  };

  return (
    <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-2xl space-y-6">
      {/* Шапка на админ панела */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
        <div className="flex items-center gap-3">
          <div className="p-2.5 bg-indigo-500/20 text-indigo-400 rounded-xl border border-indigo-500/30">
            <Shield size={22} />
          </div>
          <div>
            <h2 className="text-lg font-bold text-white">Административен Панел</h2>
            <p className="text-xs text-slate-400">Управление на кандидатурите, ролите и онлайн слушателите</p>
          </div>
        </div>

        {/* Переключване на разделите */}
        <div className="flex bg-slate-800 p-1 rounded-xl border border-slate-700">
          <button
            onClick={() => setActiveTab('apps')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-2 transition-all ${
              activeTab === 'apps' ? 'bg-indigo-600 text-white shadow-md' : 'text-slate-400 hover:text-white'
            }`}
          >
            <Mic size={14} /> Кандидатури ({applications.length})
          </button>
          <button
            onClick={() => setActiveTab('users')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-2 transition-all ${
              activeTab === 'users' ? 'bg-indigo-600 text-white shadow-md' : 'text-slate-400 hover:text-white'
            }`}
          >
            <UserCheck size={14} /> Всички Потребители ({users.length})
          </button>
        </div>
      </div>

      {/* ТАБ 1: КАНДИДАТУРИ ЗА DJ */}
      {activeTab === 'apps' && (
        <div className="space-y-4">
          {applications.length === 0 ? (
            <div className="text-center py-10 text-slate-500 text-sm">Няма чакащи кандидатури за DJ.</div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {applications.map((app) => (
                <div key={app.id} className="bg-slate-800/60 border border-slate-700/60 p-4 rounded-xl flex flex-col justify-between gap-3">
                  <div>
                    <div className="flex justify-between items-start">
                      <h4 className="font-bold text-indigo-400 text-sm">{app.username}</h4>
                      <span className="text-[10px] text-slate-500">
                        {new Date(app.created_at).toLocaleDateString()}
                      </span>
                    </div>

                    <div className="mt-2 space-y-1 text-xs">
                      <p className="text-slate-300">
                        <strong className="text-slate-400">Опит:</strong> {app.experience}
                      </p>
                      <p className="text-slate-300">
                        <strong className="text-slate-400">Причина:</strong> {app.reason}
                      </p>
                    </div>
                  </div>

                  <div className="flex gap-2 border-t border-slate-700/50 pt-3 mt-1">
                    <button
                      onClick={() => approveDJ(app)}
                      className="flex-1 bg-emerald-600 hover:bg-emerald-500 text-white py-1.5 rounded-lg text-xs font-semibold flex items-center justify-center gap-1 transition-all"
                    >
                      <Check size={14} /> Направи DJ
                    </button>
                    <button
                      onClick={() => rejectApplication(app.id)}
                      className="bg-red-500/20 hover:bg-red-500/30 text-red-400 border border-red-500/30 px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center justify-center gap-1 transition-all"
                    >
                      <X size={14} /> Откажи
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ТАБ 2: ПОТРЕБИТЕЛИ И ОНЛАЙН СТАТУС */}
      {activeTab === 'users' && (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400 uppercase">
                <th className="py-2.5 px-3">Статус</th>
                <th className="py-2.5 px-3">Потребител</th>
                <th className="py-2.5 px-3">Текуща Роля</th>
                <th className="py-2.5 px-3 text-right">Действия</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {users.map((u) => {
                const isOnline = onlineUserIds.has(u.id);
                return (
                  <tr key={u.id} className="hover:bg-slate-800/30 transition-colors">
                    <td className="py-3 px-3">
                      <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                        isOnline 
                          ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30' 
                          : 'bg-slate-800 text-slate-500 border-slate-700'
                      }`}>
                        <span className={`w-1.5 h-1.5 rounded-full ${isOnline ? 'bg-emerald-400 animate-pulse' : 'bg-slate-500'}`} />
                        {isOnline ? 'Онлайн' : 'Офлайн'}
                      </span>
                    </td>
                    <td className="py-3 px-3 font-semibold text-white flex items-center gap-2">
                      <img
                        src={u.avatar_url || 'https://via.placeholder.com/32'}
                        alt=""
                        className="w-7 h-7 rounded-full object-cover border border-slate-700"
                      />
                      {u.username || 'Слушател'}
                    </td>
                    <td className="py-3 px-3">
                      <span className={`uppercase text-[10px] font-bold px-2 py-0.5 rounded ${
                        u.role === 'admin' 
                          ? 'bg-pink-500/20 text-pink-400 border border-pink-500/30' 
                          : u.role === 'dj' 
                          ? 'bg-indigo-500/20 text-indigo-400 border border-indigo-500/30' 
                          : 'bg-slate-800 text-slate-400'
                      }`}>
                        {u.role || 'user'}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-right space-x-2">
                      {u.role !== 'admin' && (
                        <>
                          {u.role === 'dj' ? (
                            <button
                              onClick={() => updateUserRole(u.id, 'user')}
                              className="px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg text-[11px] border border-slate-700"
                            >
                              Махни DJ
                            </button>
                          ) : (
                            <button
                              onClick={() => updateUserRole(u.id, 'dj')}
                              className="px-2.5 py-1 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg text-[11px] font-semibold"
                            >
                              Направи DJ
                            </button>
                          )}
                        </>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}