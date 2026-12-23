// src/components/PlaylistManager.jsx
import { useState, useEffect } from 'react';
import { supabase } from '../supabaseClient';
import { Play, Plus, Upload, Music, Trash2, Lock, Search } from 'lucide-react';

export function PlaylistManager({ userId, isAmIDjInAir }) {
  const [playlist, setPlaylist] = useState([]);
  const [title, setTitle] = useState('');
  const [url, setUrl] = useState('');
  const [uploading, setUploading] = useState(false);
  const [activeTrackUrl, setActiveTrackUrl] = useState('');
  const [searchQuery, setSearchQuery] = useState(''); // Състояние за търсачката

  useEffect(() => {
    fetchPlaylist();
  }, []);

  const fetchPlaylist = async () => {
    const { data } = await supabase.from('playlist').select('*').order('created_at', { ascending: false });
    setPlaylist(data || []);
  };

  const handleAddLink = async (e) => {
    e.preventDefault();
    if (!title || !url) return;

    await supabase.from('playlist').insert([{ title, url, added_by: userId }]);
    setTitle('');
    setUrl('');
    fetchPlaylist();
  };

  const handleFileUpload = async (e) => {
    const file = e.target.files[0];
    if (!file) return;

    setUploading(true);
    const fileExt = file.name.split('.').pop();
    const fileName = `${Date.now()}.${fileExt}`;
    const filePath = `${fileName}`;

    const { error: uploadError } = await supabase.storage.from('songs').upload(filePath, file);

    if (!uploadError) {
      const { data } = supabase.storage.from('songs').getPublicUrl(filePath);
      await supabase.from('playlist').insert([
        { title: file.name.replace(`.${fileExt}`, ''), url: data.publicUrl, added_by: userId }
      ]);
      fetchPlaylist();
    }
    setUploading(false);
  };

  // Пускане на песен - Синхронизирано с нулиране на позицията
  const playTrack = async (track) => {
    if (!isAmIDjInAir) {
      alert('Трябва да сте в ефир, за да пускате песни!');
      return;
    }

    setActiveTrackUrl(track.url);
    await supabase.from('radio_status').update({
      current_track_url: track.url,
      current_track_title: track.title,
      is_playing: true,
      current_seek_time: 0,
      seek_updated_at: new Date().toISOString(),
      updated_at: new Date()
    }).eq('id', 1);
  };

  const deleteTrack = async (id) => {
    await supabase.from('playlist').delete().eq('id', id);
    fetchPlaylist();
  };

  // Филтриране на песните спрямо въведеното в търсачката
  const filteredPlaylist = playlist.filter((track) =>
    track.title.toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <div className="bg-slate-900 border border-slate-800 p-6 rounded-2xl shadow-xl space-y-6">
      <h3 className="text-lg font-bold text-white flex items-center gap-2">
        <Music className="text-pink-500" size={22} /> Управление на Плейлист
      </h3>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <form onSubmit={handleAddLink} className="space-y-3 bg-slate-800/50 p-4 rounded-xl border border-slate-700/50">
          <p className="text-xs font-semibold text-slate-300 uppercase">Добави Аудио Линк</p>
          <input
            type="text"
            placeholder="Име на песен / Изпълнител"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-indigo-500"
          />
          <input
            type="url"
            placeholder="https://example.com/song.mp3"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-indigo-500"
          />
          <button
            type="submit"
            className="w-full bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold py-2 rounded-lg flex items-center justify-center gap-1.5 transition-all"
          >
            <Plus size={16} /> Добави Линк
          </button>
        </form>

        <div className="bg-slate-800/50 p-4 rounded-xl border border-slate-700/50 flex flex-col justify-between">
          <div>
            <p className="text-xs font-semibold text-slate-300 uppercase">Качи MP3 от Компютър</p>
            <p className="text-[11px] text-slate-400 mt-1">Избери аудио файл от локалното си устройство.</p>
          </div>

          <label className="mt-3 cursor-pointer w-full bg-pink-600 hover:bg-pink-500 text-white text-xs font-bold py-2.5 rounded-lg flex items-center justify-center gap-2 transition-all">
            <Upload size={16} />
            {uploading ? 'Качване...' : 'Избери MP3 файл'}
            <input type="file" accept="audio/*" onChange={handleFileUpload} disabled={uploading} className="hidden" />
          </label>
        </div>
      </div>

      <div className="space-y-3">
        {/* Заглавие и Търсачка */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
          <p className="text-xs font-semibold text-slate-400 uppercase">
            Песни в плейлиста ({filteredPlaylist.length} / {playlist.length})
          </p>
          
          <div className="relative w-full sm:w-72">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
            <input
              type="text"
              placeholder="Търсене на песен..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full bg-slate-950 border border-slate-700 rounded-xl pl-9 pr-4 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500"
            />
          </div>
        </div>

        <div className="space-y-2 max-h-[300px] overflow-y-auto">
          {filteredPlaylist.length === 0 && (
            <p className="text-xs text-slate-500 py-2 text-center">Няма намерени песни.</p>
          )}

          {filteredPlaylist.map((track) => (
            <div
              key={track.id}
              className={`p-3 rounded-xl border flex items-center justify-between gap-3 transition-all ${
                activeTrackUrl === track.url
                  ? 'bg-pink-950/40 border-pink-500/50 text-pink-300'
                  : 'bg-slate-800/40 border-slate-800 hover:border-slate-700 text-slate-200'
              }`}
            >
              <div className="flex items-center gap-3 overflow-hidden">
                <button
                  onClick={() => playTrack(track)}
                  disabled={!isAmIDjInAir}
                  className={`p-2 rounded-lg shrink-0 transition-all ${
                    !isAmIDjInAir
                      ? 'bg-slate-800 text-slate-600 cursor-not-allowed'
                      : 'bg-indigo-600 hover:bg-indigo-500 text-white shadow-md cursor-pointer'
                  }`}
                  title={isAmIDjInAir ? "Пусни в ефир" : "Само DJ в ефир може да пуска"}
                >
                  {!isAmIDjInAir ? <Lock size={16} /> : <Play size={16} fill="white" />}
                </button>
                <span className="text-sm font-medium truncate">{track.title}</span>
              </div>

              <button
                onClick={() => deleteTrack(track.id)}
                className="text-slate-500 hover:text-red-400 p-1.5 transition-colors shrink-0 cursor-pointer"
                title="Изтрий"
              >
                <Trash2 size={16} />
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}