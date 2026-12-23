// src/components/DJApplicationForm.jsx
import { useState, useEffect } from 'react';
import { supabase } from '../supabaseClient';
import { Mic, CheckCircle, Clock, Send } from 'lucide-react';

export function DJApplicationForm({ username, userId }) {
  const [existingApp, setExistingApp] = useState(null);
  const [loading, setLoading] = useState(true);
  const [experience, setExperience] = useState('');
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    checkExistingApplication();
  }, [userId]);

  const checkExistingApplication = async () => {
    if (!userId) return;
    setLoading(true);
    const { data } = await supabase
      .from('dj_applications')
      .select('*')
      .eq('user_id', userId)
      .maybeSingle();

    setExistingApp(data);
    setLoading(false);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!experience.trim() || !reason.trim()) return;

    setSubmitting(true);
    const { data, error } = await supabase
      .from('dj_applications')
      .insert([
        {
          user_id: userId,
          username: username,
          experience: experience,
          reason: reason,
          status: 'pending'
        }
      ])
      .select()
      .single();

    if (!error && data) {
      setExistingApp(data);
    }
    setSubmitting(false);
  };

  if (loading) {
    return (
      <div className="bg-slate-900 border border-slate-800 p-4 rounded-2xl shadow-lg text-xs text-slate-400">
        Зареждане на статус...
      </div>
    );
  }

  // Ако потребителят ВЕЧЕ е кандидатствал:
  if (existingApp) {
    return (
      <div className="bg-slate-900 border border-slate-800 p-4 rounded-2xl shadow-lg flex flex-col gap-3">
        <div className="flex items-center gap-2 text-indigo-400 font-bold text-sm">
          <Mic size={18} /> Стани DJ
        </div>
        <div className="bg-indigo-500/10 border border-indigo-500/20 rounded-xl p-3 flex items-start gap-3">
          <Clock className="text-indigo-400 shrink-0 mt-0.5" size={20} />
          <div>
            <h5 className="text-xs font-bold text-white">Вече си изпратил кандидатура!</h5>
            <p className="text-[11px] text-slate-400 mt-1">
              Твоята молба се разглежда от администраторите. Моля, изчакай одобрение.
            </p>
            <span className="inline-block mt-2 text-[10px] uppercase font-bold px-2 py-0.5 rounded bg-indigo-500/20 text-indigo-300 border border-indigo-500/30">
              Статус: {existingApp.status === 'pending' ? 'Чака преглед' : existingApp.status}
            </span>
          </div>
        </div>
      </div>
    );
  }

  // Форма за кандидатстване
  return (
    <div className="bg-slate-900 border border-slate-800 p-4 rounded-2xl shadow-lg flex flex-col gap-3">
      <div className="flex items-center gap-2 text-indigo-400 font-bold text-sm">
        <Mic size={18} /> Стани DJ
      </div>
      <p className="text-xs text-slate-400">
        Попълни формата, за да кандидатстваш за водещ на ефира.
      </p>

      <form onSubmit={handleSubmit} className="space-y-3">
        <div>
          <label className="block text-[11px] font-semibold text-slate-300 mb-1">
            Предишен опит (ако имаш)
          </label>
          <input
            type="text"
            value={experience}
            onChange={(e) => setExperience(e.target.value)}
            placeholder="Напр. Онлайн радио, клубове, личен опит"
            required
            className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500"
          />
        </div>

        <div>
          <label className="block text-[11px] font-semibold text-slate-300 mb-1">
            Защо искаш да си DJ при нас?
          </label>
          <textarea
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Разкажи ни с каква музика и стил искаш да допринесеш..."
            rows={2}
            required
            className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500 resize-none"
          />
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="w-full bg-indigo-600 hover:bg-indigo-500 text-white font-semibold py-2 rounded-xl text-xs shadow-md transition-all flex items-center justify-center gap-2 disabled:opacity-50"
        >
          <Send size={14} /> {submitting ? 'Изпращане...' : 'Изпрати кандидатура'}
        </button>
      </form>
    </div>
  );
}