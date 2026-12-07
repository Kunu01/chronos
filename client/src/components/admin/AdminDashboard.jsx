import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Shield,
  Trash2,
  KeyRound,
  Download,
  RefreshCw,
  PlusCircle,
  CheckCircle2,
  LogOut,
  Database,
  ArrowLeft,
  ArrowUp,
  ArrowDown,
  FileUp,
  Search,
  Eye,
  EyeOff,
  Image as ImageIcon,
  Music,
  Compass,
  Sparkles,
  Lock,
  Copy,
  Check,
  AlertTriangle,
  X,
  Heart,
  Play,
  Pause,
  Radio,
  Settings,
  ImagePlus,
  Clock,
} from 'lucide-react';
import { apiRequest, optimizeCloudinaryUrl } from '../../utils/apiClient';

const ENVIRONMENT_THEMES = [
  { value: 'autumn-night', label: 'Autumn Night', dot: 'bg-amber-400' },
  { value: 'rainy-neon', label: 'Rainy Neon', dot: 'bg-cyan-400' },
  { value: 'sunset', label: 'Golden Sunset', dot: 'bg-rose-400' },
  { value: 'stars', label: 'Starlight', dot: 'bg-indigo-400' },
  { value: 'midnight', label: 'Midnight', dot: 'bg-emerald-400' },
];

const AdminDashboard = ({ onExit, initialAuthenticated = false }) => {
  const [loading, setLoading] = useState(!initialAuthenticated);
  const [genesisRequired, setGenesisRequired] = useState(false);
  const [passwordSetupRequired, setPasswordSetupRequired] = useState(false);
  const [authenticated, setAuthenticated] = useState(() => Boolean(initialAuthenticated));
  const [adminToken, setAdminToken] = useState(() =>
    initialAuthenticated ? 'prodev_master_token' : ''
  );

  // Clean 5-tab navigation
  const [activeTab, setActiveTab] = useState('stations'); // 'stations' | 'create' | 'boards' | 'music' | 'settings'

  // Login / Genesis / First-Time Password Setup State
  const [masterPassword, setMasterPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showMasterPassword, setShowMasterPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [isSettingUpPassword, setIsSettingUpPassword] = useState(false);
  const [genesisWord, setGenesisWord] = useState('cutting chai');
  const [genesisHerPin, setGenesisHerPin] = useState('123456');
  const [genesisHisPin, setGenesisHisPin] = useState('654321');
  const [authError, setAuthError] = useState('');

  // Core Data State
  const [overview, setOverview] = useState(null);
  const [logs, setLogs] = useState([]);
  const [stations, setStations] = useState([]);
  const [trackBoards, setTrackBoards] = useState([]);
  const [musicTracks, setMusicTracks] = useState([]);
  const [toast, setToast] = useState(null);

  // Passwords & Triggers Form
  const [newSecretWord, setNewSecretWord] = useState('');
  const [newHerPin, setNewHerPin] = useState('');
  const [newHisPin, setNewHisPin] = useState('');
  const [showHerPin, setShowHerPin] = useState(false);
  const [showHisPin, setShowHisPin] = useState(false);
  const [copiedTrigger, setCopiedTrigger] = useState(false);

  // New Station Form
  const [stationTitle, setStationTitle] = useState('');
  const [milestoneDate, setMilestoneDate] = useState(new Date().toISOString().split('T')[0]);
  const [environmentTheme, setEnvironmentTheme] = useState('autumn-night');
  const [secretLetter, setSecretLetter] = useState('');
  const [caption, setCaption] = useState('');
  const [mediaFile, setMediaFile] = useState(null);
  const [mediaLocalPreview, setMediaLocalPreview] = useState(null);
  const [mediaUrlInput, setMediaUrlInput] = useState('');
  const [previewIsPortrait, setPreviewIsPortrait] = useState(false);
  const [isDeploying, setIsDeploying] = useState(false);

  // Add Extra Photo to Existing Station Modal
  const [photoTargetStation, setPhotoTargetStation] = useState(null);
  const [extraPhotoFile, setExtraPhotoFile] = useState(null);
  const [extraPhotoUrl, setExtraPhotoUrl] = useState('');
  const [extraPhotoCaption, setExtraPhotoCaption] = useState('');
  const [isUploadingExtraPhoto, setIsUploadingExtraPhoto] = useState(false);

  // Trackside Photo Boards Form
  const [boardTitle, setBoardTitle] = useState('');
  const [boardCaption, setBoardCaption] = useState('');
  const [boardFile, setBoardFile] = useState(null);
  const [boardPreview, setBoardPreview] = useState(null);
  const [boardUrl, setBoardUrl] = useState('');
  const [boardPlacement, setBoardPlacement] = useState('-1');
  const [boardSide, setBoardSide] = useState('auto');
  const [isUploadingBoard, setIsUploadingBoard] = useState(false);

  // Background Music Form
  const [musicLoading, setMusicLoading] = useState(false);
  const [newTrackTitle, setNewTrackTitle] = useState('');
  const [newTrackArtist, setNewTrackArtist] = useState('');
  const [newTrackFile, setNewTrackFile] = useState(null);
  const [newTrackUrl, setNewTrackUrl] = useState('');
  const [isUploadingMusic, setIsUploadingMusic] = useState(false);
  const [playingTrackId, setPlayingTrackId] = useState(null);
  const audioPreviewRef = useRef(null);

  // Search & Modals
  const [searchQuery, setSearchQuery] = useState('');
  const [stationToDelete, setStationToDelete] = useState(null);
  const [previewStationModal, setPreviewStationModal] = useState(null);
  const [modalPolaroidFlipped, setModalPolaroidFlipped] = useState(false);
  const [showPurgeModal, setShowPurgeModal] = useState(false);
  const [isPurging, setIsPurging] = useState(false);
  const [showResetGenesisModal, setShowResetGenesisModal] = useState(false);

  const showToast = useCallback((message, type = 'success') => {
    setToast({ message, type });
  }, []);

  useEffect(() => {
    if (!toast) return undefined;
    const timer = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(timer);
  }, [toast]);

  // Previews for selected files
  useEffect(() => {
    if (mediaFile && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
      try {
        const url = URL.createObjectURL(mediaFile);
        setMediaLocalPreview(url);
        return () => URL.revokeObjectURL(url);
      } catch {
        setMediaLocalPreview(null);
      }
    }
    setMediaLocalPreview(null);
    setPreviewIsPortrait(false);
  }, [mediaFile]);

  useEffect(() => {
    if (boardFile instanceof File) {
      const url = URL.createObjectURL(boardFile);
      setBoardPreview(url);
      return () => URL.revokeObjectURL(url);
    }
    setBoardPreview(null);
  }, [boardFile]);

  useEffect(() => {
    return () => {
      if (audioPreviewRef.current) audioPreviewRef.current.pause();
    };
  }, []);

  const loadMusicTracks = useCallback(
    async (tokenOverride) => {
      const tok = tokenOverride ?? adminToken;
      try {
        setMusicLoading(true);
        const res = await apiRequest('/memories/tracks', { adminToken: tok });
        if (Array.isArray(res)) setMusicTracks(res);
      } catch {
        // ignore
      } finally {
        setMusicLoading(false);
      }
    },
    [adminToken]
  );

  const loadTrackBoards = useCallback(
    async (tokenOverride) => {
      const tok = tokenOverride ?? adminToken;
      try {
        const res = await apiRequest('/memories/boards', { adminToken: tok });
        if (Array.isArray(res)) setTrackBoards(res);
      } catch {
        // ignore
      }
    },
    [adminToken]
  );

  const loadDashboardData = useCallback(
    async (tokenOverride) => {
      const tok = tokenOverride ?? adminToken;
      try {
        const [ov, watcherLogs, st] = await Promise.all([
          apiRequest('/config/overview', { adminToken: tok }).catch(() => null),
          apiRequest('/admin/logs?limit=30', { adminToken: tok }).catch(() => []),
          apiRequest('/memories', { adminToken: tok }).catch(() => []),
        ]);
        if (ov) {
          setOverview(ov);
          setNewSecretWord(ov.secretWord || '');
        }
        if (Array.isArray(watcherLogs)) setLogs(watcherLogs);
        if (Array.isArray(st)) setStations(st);
        else setStations([]);
        await Promise.all([loadMusicTracks(tok), loadTrackBoards(tok)]);
      } catch {
        setStations([]);
      }
    },
    [adminToken, loadMusicTracks, loadTrackBoards]
  );

  const hasCheckedStatusRef = useRef(false);

  useEffect(() => {
    if (hasCheckedStatusRef.current) return;
    hasCheckedStatusRef.current = true;

    if (initialAuthenticated) {
      setAuthenticated(true);
      setLoading(false);
      const devTok =
        (typeof sessionStorage !== 'undefined'
          ? sessionStorage.getItem('chronos_admin_token')
          : null) ||
        (typeof localStorage !== 'undefined'
          ? localStorage.getItem('chronos_admin_token')
          : null) ||
        'prodev_master_token';
      setAdminToken(devTok);
      loadDashboardData(devTok);
      return;
    }

    const checkStatus = async () => {
      try {
        const savedToken =
          (typeof sessionStorage !== 'undefined'
            ? sessionStorage.getItem('chronos_admin_token')
            : '') ||
          (typeof localStorage !== 'undefined'
            ? localStorage.getItem('chronos_admin_token')
            : '') ||
          '';

        const status = await apiRequest('/auth/admin/status', { adminToken: savedToken });
        setGenesisRequired(Boolean(status?.genesisRequired));
        setPasswordSetupRequired(Boolean(status?.passwordSetupRequired));

        if (!status?.passwordSetupRequired && status?.authenticated && savedToken) {
          setAuthenticated(true);
          setAdminToken(savedToken);
          await loadDashboardData(savedToken);
        } else {
          setAuthenticated(false);
        }
      } catch {
        setAuthenticated(false);
      } finally {
        setLoading(false);
      }
    };
    checkStatus();
  }, [initialAuthenticated, loadDashboardData]);

  // Auth Handlers
  const handleGenesisSubmit = async (e) => {
    e.preventDefault();
    setAuthError('');
    try {
      const data = await apiRequest('/auth/admin/genesis', {
        method: 'POST',
        body: {
          masterPassword,
          secretWord: genesisWord,
          herPin: genesisHerPin,
          hisPin: genesisHisPin,
        },
      });
      const tok = data.adminToken || 'prodev_master_token';
      if (typeof sessionStorage !== 'undefined') sessionStorage.setItem('chronos_admin_token', tok);
      if (typeof localStorage !== 'undefined') localStorage.setItem('chronos_admin_token', tok);
      setAdminToken(tok);
      setGenesisRequired(false);
      setAuthenticated(true);
      showToast('Vault setup complete.');
      await loadDashboardData(tok);
    } catch (err) {
      setAuthError(err.message);
    }
  };

  const handlePasswordSetupSubmit = async (e) => {
    e.preventDefault();
    setAuthError('');
    const pwd = (masterPassword || '').trim();
    const conf = (confirmPassword || '').trim();

    if (pwd.length < 6) {
      setAuthError('Password must be at least 6 characters.');
      return;
    }
    if (pwd !== conf) {
      setAuthError('Passwords do not match.');
      return;
    }

    try {
      setIsSettingUpPassword(true);
      const data = await apiRequest('/auth/admin/password-setup', {
        method: 'POST',
        body: { password: pwd, confirmPassword: conf },
      });
      if (data?.adminToken) {
        if (typeof sessionStorage !== 'undefined') {
          sessionStorage.setItem('chronos_admin_token', data.adminToken);
        }
        if (typeof localStorage !== 'undefined') {
          localStorage.setItem('chronos_admin_token', data.adminToken);
        }
        setAdminToken(data.adminToken);
        setPasswordSetupRequired(false);
        setGenesisRequired(false);
        setMasterPassword('');
        setConfirmPassword('');
        setAuthenticated(true);
        showToast('Admin password set! Setup file deleted.');
        await loadDashboardData(data.adminToken);
      }
    } catch (err) {
      setAuthError(err.message || 'Failed to set password.');
    } finally {
      setIsSettingUpPassword(false);
    }
  };

  const handleLoginSubmit = async (e) => {
    if (e && e.preventDefault) e.preventDefault();
    setAuthError('');
    const input = (masterPassword || '').trim();
    if (!input) {
      setAuthError('Please enter your Master Password.');
      return;
    }

    try {
      const data = await apiRequest('/auth/admin/login', {
        method: 'POST',
        body: { masterPassword: input },
      });
      if (data?.adminToken) {
        setAdminToken(data.adminToken);
        if (typeof sessionStorage !== 'undefined') {
          sessionStorage.setItem('chronos_admin_token', data.adminToken);
        }
        if (typeof localStorage !== 'undefined') {
          localStorage.setItem('chronos_admin_token', data.adminToken);
        }
        setAuthenticated(true);
        showToast('Welcome back.');
        await loadDashboardData(data.adminToken);
      } else {
        throw new Error('Invalid master password.');
      }
    } catch (err) {
      setAuthError(err.message || 'Incorrect password.');
    }
  };

  const handleLogout = async () => {
    if (typeof localStorage !== 'undefined') localStorage.removeItem('chronos_admin_token');
    if (typeof sessionStorage !== 'undefined') sessionStorage.removeItem('chronos_admin_token');
    await apiRequest('/auth/admin/logout', { method: 'POST', adminToken }).catch(() => {});
    setAdminToken('');
    setAuthenticated(false);
    setMasterPassword('');
    showToast('Logged out.');
  };

  // Station Handlers
  const handleCreateStation = async (e) => {
    e.preventDefault();
    if (!stationTitle.trim()) {
      showToast('Please enter a station title.', 'error');
      return;
    }
    try {
      setIsDeploying(true);
      const formData = new FormData();
      formData.append('stationTitle', stationTitle.trim());
      formData.append('milestoneDate', milestoneDate);
      formData.append('environmentTheme', environmentTheme);
      formData.append('secretLetter', secretLetter);
      formData.append('caption', caption);
      formData.append('displayType', 'billboard');
      if (mediaFile) formData.append('mediaFile', mediaFile);
      else if (mediaUrlInput.trim()) formData.append('mediaUrl', mediaUrlInput.trim());

      await apiRequest('/memories/stations', {
        method: 'POST',
        adminToken,
        body: formData,
      });

      showToast(`Station "${stationTitle.trim()}" added.`);
      setStationTitle('');
      setSecretLetter('');
      setCaption('');
      setMediaFile(null);
      setMediaUrlInput('');
      await loadDashboardData();
      setActiveTab('stations');
    } catch (err) {
      showToast(err.message || 'Failed to add station.', 'error');
    } finally {
      setIsDeploying(false);
    }
  };

  const handleAddExtraPhoto = async (e) => {
    e.preventDefault();
    if (!photoTargetStation) return;
    if (!extraPhotoFile && !extraPhotoUrl.trim()) {
      showToast('Select an image file or enter a URL.', 'error');
      return;
    }
    try {
      setIsUploadingExtraPhoto(true);
      const formData = new FormData();
      formData.append('type', 'photo');
      formData.append('caption', extraPhotoCaption.trim());
      if (extraPhotoFile) formData.append('mediaFile', extraPhotoFile);
      else formData.append('mediaUrl', extraPhotoUrl.trim());

      await apiRequest(`/memories/stations/${photoTargetStation._id}/assets`, {
        method: 'POST',
        adminToken,
        body: formData,
      });

      showToast('Photo added to station (extra photos appear between stations too).');
      setPhotoTargetStation(null);
      setExtraPhotoFile(null);
      setExtraPhotoUrl('');
      setExtraPhotoCaption('');
      await loadDashboardData();
    } catch (err) {
      showToast(err.message || 'Failed to add photo.', 'error');
    } finally {
      setIsUploadingExtraPhoto(false);
    }
  };

  const confirmDeleteStation = async () => {
    if (!stationToDelete) return;
    try {
      await apiRequest(`/memories/stations/${stationToDelete._id}`, {
        method: 'DELETE',
        adminToken,
      });
      showToast(`Deleted "${stationToDelete.stationTitle}".`);
      setStationToDelete(null);
      await loadDashboardData();
    } catch (err) {
      showToast(err.message || 'Failed to delete station.', 'error');
    }
  };

  const handleReorderStation = async (index, direction) => {
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= stations.length) return;
    const current = stations[index];
    const swapWith = stations[targetIdx];
    try {
      await Promise.all([
        apiRequest(`/memories/stations/${current._id}`, {
          method: 'PUT',
          adminToken,
          body: { trackOrder: swapWith.trackOrder },
        }),
        apiRequest(`/memories/stations/${swapWith._id}`, {
          method: 'PUT',
          adminToken,
          body: { trackOrder: current.trackOrder },
        }),
      ]);
      showToast('Order updated.');
      await loadDashboardData();
    } catch (err) {
      showToast(err.message || 'Could not reorder.', 'error');
    }
  };

  const handlePurgeAllStations = async () => {
    try {
      setIsPurging(true);
      await apiRequest('/admin/purge-stations', { method: 'POST', adminToken });
      setStations([]);
      setShowPurgeModal(false);
      showToast('All stations cleared.');
      await loadDashboardData();
    } catch (err) {
      showToast(err.message || 'Failed to clear stations.', 'error');
    } finally {
      setIsPurging(false);
    }
  };

  // Trackside Board Handlers
  const handleUploadBoard = async (e) => {
    e.preventDefault();
    if (!boardFile && !boardUrl.trim()) {
      showToast('Please select an image or paste an image URL.', 'error');
      return;
    }
    try {
      setIsUploadingBoard(true);
      const formData = new FormData();
      formData.append('title', boardTitle.trim());
      formData.append('caption', boardCaption.trim());
      formData.append('afterStationIndex', boardPlacement);
      formData.append('side', boardSide);
      if (boardFile) formData.append('imageFile', boardFile);
      else formData.append('imageUrl', boardUrl.trim());

      await apiRequest('/memories/boards', {
        method: 'POST',
        adminToken,
        body: formData,
      });

      showToast('Trackside photo board added!');
      setBoardTitle('');
      setBoardCaption('');
      setBoardFile(null);
      setBoardUrl('');
      setBoardPlacement('-1');
      setBoardSide('auto');
      await loadTrackBoards();
    } catch (err) {
      showToast(err.message || 'Failed to add board.', 'error');
    } finally {
      setIsUploadingBoard(false);
    }
  };

  const handleDeleteBoard = async (boardId) => {
    try {
      await apiRequest(`/memories/boards/${boardId}`, {
        method: 'DELETE',
        adminToken,
      });
      showToast('Trackside board removed.');
      await loadTrackBoards();
    } catch (err) {
      showToast(err.message || 'Failed to remove board.', 'error');
    }
  };

  // Music Handlers
  const handleUploadMusic = async (e) => {
    e.preventDefault();
    if (!newTrackTitle.trim()) {
      showToast('Song title is required.', 'error');
      return;
    }
    if (!newTrackFile && !newTrackUrl.trim()) {
      showToast('Select an audio file or paste an audio URL.', 'error');
      return;
    }
    try {
      setIsUploadingMusic(true);
      const formData = new FormData();
      formData.append('title', newTrackTitle.trim());
      formData.append('artist', newTrackArtist.trim() || 'Ambient');
      if (newTrackFile) formData.append('audioFile', newTrackFile);
      else formData.append('audioUrl', newTrackUrl.trim());

      await apiRequest('/memories/tracks', {
        method: 'POST',
        adminToken,
        body: formData,
      });

      showToast('Song added to Vault queue.');
      setNewTrackTitle('');
      setNewTrackArtist('');
      setNewTrackFile(null);
      setNewTrackUrl('');
      await loadMusicTracks();
    } catch (err) {
      showToast(err.message || 'Failed to upload song.', 'error');
    } finally {
      setIsUploadingMusic(false);
    }
  };

  const handleDeleteMusic = async (trackId) => {
    try {
      await apiRequest(`/memories/tracks/${trackId}`, {
        method: 'DELETE',
        adminToken,
      });
      if (playingTrackId === trackId && audioPreviewRef.current) {
        audioPreviewRef.current.pause();
        setPlayingTrackId(null);
      }
      showToast('Song removed.');
      await loadMusicTracks();
    } catch (err) {
      showToast(err.message || 'Failed to remove song.', 'error');
    }
  };

  const togglePreviewTrack = (track) => {
    if (playingTrackId === track._id) {
      audioPreviewRef.current?.pause();
      setPlayingTrackId(null);
    } else {
      audioPreviewRef.current?.pause();
      const audio = new Audio(track.url);
      audioPreviewRef.current = audio;
      audio.play().catch(() => {});
      audio.onended = () => setPlayingTrackId(null);
      setPlayingTrackId(track._id);
    }
  };

  // Settings Handlers
  const handleUpdateCredentials = async (e) => {
    e.preventDefault();
    try {
      const res = await apiRequest('/config/passwords', {
        method: 'PUT',
        adminToken,
        body: { newSecretWord, newHerPin, newHisPin },
      });
      showToast(res.message || 'Passwords updated.');
      setNewHerPin('');
      setNewHisPin('');
      await loadDashboardData();
    } catch (err) {
      showToast(err.message || 'Failed to update credentials.', 'error');
    }
  };

  const handleExportBackup = async () => {
    try {
      const backup = await apiRequest('/admin/backup', { adminToken });
      const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'chronos_backup.json';
      a.click();
      URL.revokeObjectURL(url);
      showToast('Backup downloaded.');
    } catch (err) {
      showToast(err.message || 'Export failed.', 'error');
    }
  };

  const handleRestoreBackup = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const payload = Array.isArray(parsed) ? parsed : parsed.stations;
      const res = await apiRequest('/admin/restore', {
        method: 'POST',
        adminToken,
        body: { stations: payload },
      });
      showToast(res.message || 'Backup restored.');
      await loadDashboardData();
    } catch (err) {
      showToast(`Restore failed: ${err.message}`, 'error');
    } finally {
      e.target.value = '';
    }
  };

  const handleResetToGenesis = async () => {
    try {
      await apiRequest('/auth/admin/reset-genesis', { method: 'POST', adminToken });
      if (typeof localStorage !== 'undefined') localStorage.removeItem('chronos_admin_token');
      if (typeof sessionStorage !== 'undefined') sessionStorage.removeItem('chronos_admin_token');
      setShowResetGenesisModal(false);
      setAdminToken('');
      setAuthenticated(false);
      setGenesisRequired(true);
      showToast('Vault reset to initial setup.');
    } catch (err) {
      showToast(err.message || 'Reset failed.', 'error');
    }
  };

  const filteredStations = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return stations;
    return stations.filter(
      (st) =>
        (st.stationTitle || '').toLowerCase().includes(q) ||
        (st.secretLetter || '').toLowerCase().includes(q) ||
        (st.assets?.[0]?.caption || '').toLowerCase().includes(q)
    );
  }, [stations, searchQuery]);

  // Loading View
  if (loading) {
    return (
      <div className="flex h-[100dvh] w-full items-center justify-center bg-[#090B10] text-sm text-neutral-400">
        <RefreshCw className="mr-2 h-4 w-4 animate-spin text-cyan-400" />
        Loading Admin Studio...
      </div>
    );
  }

  // Auth / Login Gate
  if (!authenticated) {
    return (
      <div className="relative flex min-h-[100dvh] w-full items-center justify-center bg-[#090B10] px-4 py-10 text-neutral-100">
        <div className="w-full max-w-md rounded-2xl border border-white/10 bg-neutral-900/80 p-6 sm:p-8 shadow-2xl backdrop-blur-xl">
          <div className="mb-6 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-cyan-500/15 text-cyan-400">
                <Shield className="h-5 w-5" />
              </div>
              <div>
                <h1 className="text-lg font-bold text-white">Chronos Admin</h1>
                <p className="text-xs text-neutral-400">
                  {passwordSetupRequired
                    ? 'First-Time Password Setup'
                    : genesisRequired
                    ? 'Initial Vault Setup'
                    : 'Enter Master Password'}
                </p>
              </div>
            </div>
            {onExit && (
              <button
                type="button"
                onClick={onExit}
                className="rounded-lg border border-white/10 px-2.5 py-1.5 text-xs text-neutral-400 hover:bg-white/5 hover:text-white"
              >
                Back
              </button>
            )}
          </div>

          {authError && (
            <div className="mb-4 flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-300">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>{authError}</span>
            </div>
          )}

          {passwordSetupRequired ? (
            <form onSubmit={handlePasswordSetupSubmit} className="space-y-4 text-xs">
              <p className="rounded-xl border border-cyan-500/20 bg-cyan-500/10 px-3.5 py-2.5 text-cyan-200 leading-relaxed">
                Set your Admin password for the first time. Once saved, the one-time setup file is automatically deleted.
              </p>

              <div>
                <label className="mb-1.5 block font-medium text-neutral-300">New Password *</label>
                <div className="relative">
                  <input
                    type={showMasterPassword ? 'text' : 'password'}
                    value={masterPassword}
                    onChange={(e) => setMasterPassword(e.target.value)}
                    placeholder="Minimum 6 characters..."
                    required
                    minLength={6}
                    autoFocus
                    className="w-full rounded-xl border border-white/10 bg-neutral-950 px-3.5 py-2.5 pr-10 text-sm text-white focus:border-cyan-400 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowMasterPassword((s) => !s)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-500 hover:text-neutral-300"
                  >
                    {showMasterPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label className="mb-1.5 block font-medium text-neutral-300">Confirm Password *</label>
                <div className="relative">
                  <input
                    type={showConfirmPassword ? 'text' : 'password'}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter password..."
                    required
                    minLength={6}
                    className="w-full rounded-xl border border-white/10 bg-neutral-950 px-3.5 py-2.5 pr-10 text-sm text-white focus:border-cyan-400 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPassword((s) => !s)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-500 hover:text-neutral-300"
                  >
                    {showConfirmPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={isSettingUpPassword}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-cyan-500 py-3 text-xs font-bold uppercase tracking-wider text-neutral-950 hover:bg-cyan-400 transition disabled:opacity-50"
              >
                <KeyRound className="h-4 w-4" />
                <span>{isSettingUpPassword ? 'Setting Password...' : 'Set Password & Open Studio'}</span>
              </button>
            </form>
          ) : genesisRequired ? (
            <form onSubmit={handleGenesisSubmit} className="space-y-4 text-xs">
              <div>
                <label className="mb-1.5 block font-medium text-neutral-300">Master Password *</label>
                <input
                  type="password"
                  value={masterPassword}
                  onChange={(e) => setMasterPassword(e.target.value)}
                  placeholder="Create a strong admin password"
                  required
                  className="w-full rounded-xl border border-white/10 bg-neutral-950 px-3.5 py-2.5 text-sm text-white focus:border-cyan-400 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1.5 block font-medium text-neutral-300">Secret Recipe Word *</label>
                <input
                  type="text"
                  value={genesisWord}
                  onChange={(e) => setGenesisWord(e.target.value)}
                  required
                  className="w-full rounded-xl border border-white/10 bg-neutral-950 px-3.5 py-2.5 text-sm text-white focus:border-cyan-400 focus:outline-none"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1.5 block font-medium text-neutral-300">Her 6-Digit PIN</label>
                  <input
                    type="text"
                    maxLength={6}
                    value={genesisHerPin}
                    onChange={(e) => setGenesisHerPin(e.target.value)}
                    required
                    className="w-full rounded-xl border border-white/10 bg-neutral-950 px-3 py-2 text-center font-mono text-sm text-white focus:border-cyan-400 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block font-medium text-neutral-300">His 6-Digit PIN</label>
                  <input
                    type="text"
                    maxLength={6}
                    value={genesisHisPin}
                    onChange={(e) => setGenesisHisPin(e.target.value)}
                    required
                    className="w-full rounded-xl border border-white/10 bg-neutral-950 px-3 py-2 text-center font-mono text-sm text-white focus:border-cyan-400 focus:outline-none"
                  />
                </div>
              </div>
              <button
                type="submit"
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-cyan-500 py-3 text-xs font-bold uppercase tracking-wider text-neutral-950 hover:bg-cyan-400 transition"
              >
                <Sparkles className="h-4 w-4" />
                <span>Save &amp; Open Studio</span>
              </button>
            </form>
          ) : (
            <form onSubmit={handleLoginSubmit} className="space-y-4 text-xs">
              <div>
                <label className="mb-1.5 block font-medium text-neutral-300">Master Password</label>
                <div className="relative">
                  <input
                    type={showMasterPassword ? 'text' : 'password'}
                    value={masterPassword}
                    onChange={(e) => setMasterPassword(e.target.value)}
                    placeholder="Enter password..."
                    required
                    autoFocus
                    className="w-full rounded-xl border border-white/10 bg-neutral-950 px-3.5 py-2.5 pr-10 text-sm text-white focus:border-cyan-400 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowMasterPassword((s) => !s)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-500 hover:text-neutral-300"
                  >
                    {showMasterPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
              <button
                type="submit"
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-cyan-500 py-3 text-xs font-bold uppercase tracking-wider text-neutral-950 hover:bg-cyan-400 transition"
              >
                <Lock className="h-4 w-4" />
                <span>Unlock Studio</span>
              </button>
            </form>
          )}
        </div>
      </div>
    );
  }

  const previewUrl = mediaLocalPreview || mediaUrlInput || '';

  return (
    <div className="flex h-[100dvh] w-full flex-col bg-[#090B10] text-neutral-100">
      {/* Toast Notification */}
      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: -16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -16 }}
            className={`fixed top-4 right-4 z-50 flex items-center gap-2 rounded-xl border px-4 py-2.5 text-xs font-medium shadow-xl backdrop-blur-xl ${
              toast.type === 'error'
                ? 'border-rose-500/40 bg-rose-950/90 text-rose-200'
                : 'border-emerald-500/40 bg-emerald-950/90 text-emerald-200'
            }`}
          >
            {toast.type === 'error' ? (
              <AlertTriangle className="h-4 w-4 text-rose-400" />
            ) : (
              <CheckCircle2 className="h-4 w-4 text-emerald-400" />
            )}
            <span>{toast.message}</span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Clean Top Header */}
      <header className="shrink-0 border-b border-white/10 bg-neutral-950/90 px-4 sm:px-6 py-3">
        <div className="mx-auto flex max-w-6xl items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-cyan-500/15 text-cyan-400">
              <Shield className="h-4 w-4" />
            </div>
            <div>
              <h1 className="text-sm font-bold text-white leading-tight">Chronos Studio</h1>
              <p className="text-[11px] text-neutral-400">
                {stations.length} Stations • {trackBoards.length} Track Boards • {musicTracks.length} Songs
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 text-xs">
            {onExit && (
              <button
                type="button"
                onClick={onExit}
                className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-1.5 text-neutral-300 hover:bg-white/10 hover:text-white"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Back</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleLogout}
              className="flex items-center gap-1.5 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-1.5 text-rose-300 hover:bg-rose-500/20"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Logout</span>
            </button>
          </div>
        </div>
      </header>

      {/* Simple 5-Tab Bar */}
      <nav className="shrink-0 border-b border-white/10 bg-neutral-950 px-4 sm:px-6">
        <div className="mx-auto flex max-w-6xl items-center gap-1.5 overflow-x-auto py-2 no-scrollbar">
          {[
            { id: 'stations', label: 'Stations', icon: Compass, count: stations.length },
            { id: 'create', label: 'Add Station', icon: PlusCircle },
            { id: 'boards', label: 'Track Boards', icon: ImageIcon, count: trackBoards.length },
            { id: 'music', label: 'Music', icon: Music, count: musicTracks.length },
            { id: 'settings', label: 'Settings', icon: Settings },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`relative flex shrink-0 items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-medium transition ${
                  active
                    ? 'text-cyan-200'
                    : 'text-neutral-400 hover:bg-white/5 hover:text-white'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="adminTabActivePill"
                    transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                    className="absolute inset-0 -z-0 rounded-xl border border-cyan-500/40 bg-cyan-500/15"
                  />
                )}
                <Icon className="relative z-10 h-3.5 w-3.5" />
                <span className="relative z-10">{tab.label}</span>
                {typeof tab.count === 'number' && (
                  <span className="relative z-10 ml-0.5 rounded-full bg-white/10 px-1.5 py-0.5 text-[10px]">
                    {tab.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </nav>

      {/* Main Content */}
      <main className="flex-1 overflow-y-auto px-4 sm:px-6 py-6">
        <div className="mx-auto max-w-6xl">
          {/* =============================================================== */}
          {/* TAB 1: STATIONS                                                  */}
          {/* =============================================================== */}
          {activeTab === 'stations' && (
            <div className="space-y-5">
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
                <div className="relative flex-1">
                  <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-neutral-500" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search stations..."
                    className="w-full rounded-xl border border-white/10 bg-neutral-900 pl-10 pr-4 py-2.5 text-xs text-white placeholder-neutral-500 focus:border-cyan-400 focus:outline-none"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setActiveTab('create')}
                    className="flex items-center gap-1.5 rounded-xl bg-cyan-500 px-4 py-2.5 text-xs font-bold text-neutral-950 hover:bg-cyan-400 transition"
                  >
                    <PlusCircle className="h-4 w-4" />
                    <span>Add Station</span>
                  </button>
                  {stations.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setShowPurgeModal(true)}
                      className="flex items-center gap-1.5 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2.5 text-xs font-medium text-rose-300 hover:bg-rose-500/20 transition"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>Clear All</span>
                    </button>
                  )}
                </div>
              </div>

              {filteredStations.length === 0 ? (
                <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-white/15 bg-neutral-900/40 py-16 text-center">
                  <Compass className="h-10 w-10 text-neutral-600 mb-3" />
                  <p className="text-sm font-medium text-neutral-200">No stations yet</p>
                  <p className="text-xs text-neutral-500 mt-1 max-w-xs">
                    Add your first memory station. Its photo and title will appear right on the 3D station board.
                  </p>
                  <button
                    type="button"
                    onClick={() => setActiveTab('create')}
                    className="mt-4 rounded-xl bg-cyan-500 px-4 py-2 text-xs font-bold text-neutral-950 hover:bg-cyan-400"
                  >
                    Create First Station
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
                  {filteredStations.map((st, idx) => {
                    const photos = (st.assets || []).filter((a) => a?.url);
                    const coverUrl = photos[0]?.url;
                    const themeObj = ENVIRONMENT_THEMES.find((t) => t.value === st.environmentTheme);

                    return (
                      <div
                        key={st._id || idx}
                        className="flex flex-col overflow-hidden rounded-2xl border border-white/10 bg-neutral-900/70 transition hover:border-white/20"
                      >
                        <div
                          onClick={() => {
                            setPreviewStationModal(st);
                            setModalPolaroidFlipped(false);
                          }}
                          className="relative h-44 w-full cursor-pointer bg-neutral-950 overflow-hidden"
                        >
                          {coverUrl ? (
                            <img
                              src={optimizeCloudinaryUrl(coverUrl, 600)}
                              alt={st.stationTitle}
                              className="h-full w-full object-cover transition duration-300 hover:scale-105"
                            />
                          ) : (
                            <div className="flex h-full w-full items-center justify-center text-neutral-600">
                              <ImageIcon className="h-8 w-8" />
                            </div>
                          )}
                          <div className="absolute top-2.5 left-2.5 rounded-lg bg-black/75 px-2 py-1 text-[11px] font-semibold text-white backdrop-blur">
                            Station #{idx + 1}
                          </div>
                          {photos.length > 1 && (
                            <div className="absolute top-2.5 right-2.5 rounded-lg bg-black/75 px-2 py-1 text-[11px] text-cyan-300 backdrop-blur">
                              +{photos.length - 1} between-station
                            </div>
                          )}
                        </div>

                        <div className="flex flex-1 flex-col justify-between p-4">
                          <div>
                            <div className="flex items-center justify-between text-[11px] text-neutral-400 mb-1">
                              <span>
                                {st.milestoneDate
                                  ? new Date(st.milestoneDate).toLocaleDateString('en-US', {
                                      month: 'short',
                                      day: 'numeric',
                                      year: 'numeric',
                                    })
                                  : ''}
                              </span>
                              {themeObj && (
                                <span className="flex items-center gap-1.5">
                                  <span className={`h-2 w-2 rounded-full ${themeObj.dot}`} />
                                  {themeObj.label}
                                </span>
                              )}
                            </div>
                            <h3 className="text-sm font-bold text-white line-clamp-1">
                              {st.stationTitle}
                            </h3>
                            {(st.assets?.[0]?.caption || st.secretLetter) && (
                              <p className="mt-1 text-xs text-neutral-400 line-clamp-2">
                                {st.assets?.[0]?.caption || st.secretLetter}
                              </p>
                            )}
                          </div>

                          <div className="mt-4 flex items-center justify-between border-t border-white/10 pt-3">
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                disabled={idx === 0}
                                onClick={() => handleReorderStation(idx, -1)}
                                className="rounded-lg p-1.5 text-neutral-400 hover:bg-white/10 hover:text-white disabled:opacity-30"
                                title="Move up"
                              >
                                <ArrowUp className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={idx === stations.length - 1}
                                onClick={() => handleReorderStation(idx, 1)}
                                className="rounded-lg p-1.5 text-neutral-400 hover:bg-white/10 hover:text-white disabled:opacity-30"
                                title="Move down"
                              >
                                <ArrowDown className="h-3.5 w-3.5" />
                              </button>
                            </div>

                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => setPhotoTargetStation(st)}
                                className="flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-[11px] font-medium text-neutral-200 hover:bg-white/10"
                                title="Add extra photo to this station"
                              >
                                <ImagePlus className="h-3.5 w-3.5 text-cyan-400" />
                                <span>Add Photo</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => setStationToDelete(st)}
                                className="rounded-lg border border-rose-500/20 bg-rose-500/10 p-1.5 text-rose-400 hover:bg-rose-500/20"
                                title="Delete station"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* =============================================================== */}
          {/* TAB 2: ADD STATION                                               */}
          {/* =============================================================== */}
          {activeTab === 'create' && (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              <div className="rounded-2xl border border-white/10 bg-neutral-900/70 p-5 sm:p-6 lg:col-span-7">
                <h2 className="text-base font-bold text-white mb-1">Add New Station</h2>
                <p className="text-xs text-neutral-400 mb-5">
                  The photo &amp; text you add here appear directly on the 3D station board.
                </p>

                <form onSubmit={handleCreateStation} className="space-y-4 text-xs">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="mb-1.5 block font-medium text-neutral-300">
                        Station Title *
                      </label>
                      <input
                        type="text"
                        value={stationTitle}
                        onChange={(e) => setStationTitle(e.target.value)}
                        placeholder="e.g. First Cutting Chai"
                        required
                        className="w-full rounded-xl border border-white/10 bg-neutral-950 px-3.5 py-2.5 text-white placeholder-neutral-600 focus:border-cyan-400 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="mb-1.5 block font-medium text-neutral-300">Date *</label>
                      <input
                        type="date"
                        value={milestoneDate}
                        onChange={(e) => setMilestoneDate(e.target.value)}
                        required
                        className="w-full rounded-xl border border-white/10 bg-neutral-950 px-3.5 py-2.5 text-white focus:border-cyan-400 focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="mb-1.5 block font-medium text-neutral-300">
                      Atmosphere <span className="text-neutral-500 font-normal">(Optional)</span>
                    </label>
                    <div className="flex flex-wrap gap-2">
                      {ENVIRONMENT_THEMES.map((th) => (
                        <button
                          key={th.value}
                          type="button"
                          onClick={() => setEnvironmentTheme(th.value)}
                          className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs transition ${
                            environmentTheme === th.value
                              ? 'border-cyan-400/60 bg-cyan-500/15 text-white'
                              : 'border-white/10 bg-neutral-950 text-neutral-400 hover:text-white'
                          }`}
                        >
                          <span className={`h-2 w-2 rounded-full ${th.dot}`} />
                          <span>{th.label}</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="mb-1.5 block font-medium text-neutral-300">
                        Upload Photo <span className="text-neutral-500 font-normal">(Optional)</span>
                      </label>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) {
                            setMediaFile(file);
                            setMediaUrlInput('');
                          }
                        }}
                        className="w-full rounded-xl border border-white/10 bg-neutral-950 px-3 py-2 text-neutral-400 file:mr-3 file:rounded-lg file:border-0 file:bg-cyan-500/20 file:px-3 file:py-1 file:text-xs file:font-medium file:text-cyan-300"
                      />
                    </div>
                    <div>
                      <label className="mb-1.5 block font-medium text-neutral-300">
                        Or Paste Image URL <span className="text-neutral-500 font-normal">(Optional)</span>
                      </label>
                      <input
                        type="url"
                        value={mediaUrlInput}
                        onChange={(e) => {
                          setMediaUrlInput(e.target.value);
                          if (e.target.value) setMediaFile(null);
                        }}
                        placeholder="https://..."
                        className="w-full rounded-xl border border-white/10 bg-neutral-950 px-3.5 py-2.5 text-white placeholder-neutral-600 focus:border-cyan-400 focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="mb-1.5 block font-medium text-neutral-300">
                      Board Caption <span className="text-neutral-500 font-normal">(Optional)</span>
                    </label>
                    <input
                      type="text"
                      value={caption}
                      onChange={(e) => setCaption(e.target.value)}
                      placeholder="Short one-line memory..."
                      className="w-full rounded-xl border border-white/10 bg-neutral-950 px-3.5 py-2.5 text-white placeholder-neutral-600 focus:border-cyan-400 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="mb-1.5 block font-medium text-neutral-300">
                      Secret Letter <span className="text-neutral-500 font-normal">(Optional)</span>
                    </label>
                    <textarea
                      rows={3}
                      value={secretLetter}
                      onChange={(e) => setSecretLetter(e.target.value)}
                      placeholder="Write a personal note..."
                      className="w-full rounded-xl border border-white/10 bg-neutral-950 px-3.5 py-2.5 text-white placeholder-neutral-600 focus:border-cyan-400 focus:outline-none"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={isDeploying}
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-cyan-500 py-3 text-xs font-bold uppercase tracking-wider text-neutral-950 hover:bg-cyan-400 transition disabled:opacity-50"
                  >
                    {isDeploying ? (
                      <>
                        <RefreshCw className="h-4 w-4 animate-spin" />
                        <span>Saving Station...</span>
                      </>
                    ) : (
                      <>
                        <PlusCircle className="h-4 w-4" />
                        <span>Save Station</span>
                      </>
                    )}
                  </button>
                </form>
              </div>

              {/* Adaptive Live 3D Station Board + Secret Postcard Preview */}
              <div className="rounded-2xl border border-white/10 bg-neutral-900/70 p-5 sm:p-6 lg:col-span-5 flex flex-col justify-between gap-4">
                <div>
                  <div className="flex items-center justify-between mb-3">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-neutral-400">
                      3D Station Board Preview
                    </p>
                    {previewUrl && (
                      <span className="rounded-full border border-amber-400/30 bg-amber-500/10 px-2.5 py-0.5 font-mono text-[10px] text-amber-300">
                        {previewIsPortrait ? 'Vertical Board' : 'Horizontal Board'}
                      </span>
                    )}
                  </div>

                  <div className="rounded-2xl border-2 border-amber-500/45 bg-gradient-to-br from-[#190915] via-[#120710] to-[#0B050B] p-4 shadow-[0_20px_50px_rgba(0,0,0,0.65)]">
                    <div
                      className={`flex gap-4 ${
                        previewUrl && previewIsPortrait
                          ? 'flex-col items-center text-center'
                          : 'items-center'
                      }`}
                    >
                      <div
                        className={`shrink-0 overflow-hidden rounded-xl border border-amber-400/50 bg-neutral-950 flex items-center justify-center shadow-inner transition-all ${
                          previewUrl && previewIsPortrait
                            ? 'w-40 aspect-[3/4]'
                            : 'h-28 w-28'
                        }`}
                      >
                        {previewUrl ? (
                          <img
                            src={previewUrl}
                            alt="Station board preview"
                            onLoad={(e) => {
                              const { naturalWidth, naturalHeight } = e.currentTarget;
                              if (naturalWidth && naturalHeight) {
                                setPreviewIsPortrait(naturalHeight > naturalWidth * 1.05);
                              }
                            }}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <ImageIcon className="h-7 w-7 text-neutral-700" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1 text-center">
                        <p className="text-[10px] font-mono uppercase tracking-widest text-rose-300">
                          STATION 0{stations.length + 1} • {milestoneDate || 'DATE'}
                        </p>
                        <h3 className="mt-1 font-serif text-lg font-bold text-white truncate">
                          {stationTitle || 'Station Title'}
                        </h3>
                        <p className="mt-1 text-xs italic text-amber-300 line-clamp-2">
                          {caption || 'Optional board caption'}
                        </p>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Mini Archival Secret Note Preview */}
                <div className="rounded-xl border border-stone-300/20 bg-[#FAF6EE] p-3.5 text-stone-900 shadow-md">
                  <div className="flex items-center justify-between border-b border-stone-300/70 pb-1.5">
                    <span className="font-mono text-[9px] font-bold uppercase tracking-widest text-rose-800">
                      POLAROID FLIP NOTE PREVIEW
                    </span>
                    <span className="font-mono text-[9px] text-stone-500">
                      {milestoneDate || 'ARCHIVE'}
                    </span>
                  </div>
                  <p className="mt-2 font-serif text-xs italic leading-relaxed text-stone-700 line-clamp-3">
                    &ldquo;
                    {secretLetter ||
                      caption ||
                      'Every kilometer along these rails holds a piece of our story.'}
                    &rdquo;
                  </p>
                </div>

                <p className="text-[11px] text-neutral-500">
                  Tip: Extra photos between stations can be added from the <strong className="text-neutral-300">Track Boards</strong> tab or via <strong className="text-neutral-300">Add Photo</strong> on any station card.
                </p>
              </div>
            </div>
          )}

          {/* =============================================================== */}
          {/* TAB 3: TRACK BOARDS (BETWEEN STATIONS)                           */}
          {/* =============================================================== */}
          {activeTab === 'boards' && (
            <div className="space-y-6">
              <div className="rounded-2xl border border-white/10 bg-neutral-900/70 p-5 sm:p-6">
                <h2 className="text-base font-bold text-white mb-1">
                  Between-Station Image Boards
                </h2>
                <p className="text-xs text-neutral-400 mb-5">
                  Upload photos to appear on illuminated 3D boards along the railway track between stations.
                </p>

                <form onSubmit={handleUploadBoard} className="space-y-4 text-xs">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="mb-1.5 block font-medium text-neutral-300">
                        Upload Image *
                      </label>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) {
                            setBoardFile(f);
                            setBoardUrl('');
                          }
                        }}
                        className="w-full rounded-xl border border-white/10 bg-neutral-950 px-3 py-2 text-neutral-400 file:mr-3 file:rounded-lg file:border-0 file:bg-cyan-500/20 file:px-3 file:py-1 file:text-xs file:font-medium file:text-cyan-300"
                      />
                    </div>
                    <div>
                      <label className="mb-1.5 block font-medium text-neutral-300">
                        Or Paste Image URL
                      </label>
                      <input
                        type="url"
                        value={boardUrl}
                        onChange={(e) => {
                          setBoardUrl(e.target.value);
                          if (e.target.value) setBoardFile(null);
                        }}
                        placeholder="https://..."
                        className="w-full rounded-xl border border-white/10 bg-neutral-950 px-3.5 py-2.5 text-white placeholder-neutral-600 focus:border-cyan-400 focus:outline-none"
                      />
                    </div>
                  </div>

                  {boardPreview && (
                    <div className="h-32 w-48 overflow-hidden rounded-xl border border-white/15 bg-neutral-950">
                      <img src={boardPreview} alt="Board preview" className="h-full w-full object-cover" />
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    <div>
                      <label className="mb-1.5 block font-medium text-neutral-300">Title (Optional)</label>
                      <input
                        type="text"
                        value={boardTitle}
                        onChange={(e) => setBoardTitle(e.target.value)}
                        placeholder="e.g. Rainy Walk"
                        className="w-full rounded-xl border border-white/10 bg-neutral-950 px-3.5 py-2.5 text-white placeholder-neutral-600 focus:border-cyan-400 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="mb-1.5 block font-medium text-neutral-300">Caption (Optional)</label>
                      <input
                        type="text"
                        value={boardCaption}
                        onChange={(e) => setBoardCaption(e.target.value)}
                        placeholder="Short caption on board..."
                        className="w-full rounded-xl border border-white/10 bg-neutral-950 px-3.5 py-2.5 text-white placeholder-neutral-600 focus:border-cyan-400 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="mb-1.5 block font-medium text-neutral-300">Placement</label>
                      <select
                        value={boardPlacement}
                        onChange={(e) => setBoardPlacement(e.target.value)}
                        className="w-full rounded-xl border border-white/10 bg-neutral-950 px-3 py-2.5 text-white focus:border-cyan-400 focus:outline-none"
                      >
                        <option value="-1">Auto (Between all stations)</option>
                        {stations.slice(0, -1).map((st, idx) => (
                          <option key={st._id || idx} value={String(idx)}>
                            After Station #{idx + 1} ({st.stationTitle})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="mb-1.5 block font-medium text-neutral-300">Track Side</label>
                      <select
                        value={boardSide}
                        onChange={(e) => setBoardSide(e.target.value)}
                        className="w-full rounded-xl border border-white/10 bg-neutral-950 px-3 py-2.5 text-white focus:border-cyan-400 focus:outline-none"
                      >
                        <option value="auto">Auto (Alternate Left/Right)</option>
                        <option value="left">Left Side</option>
                        <option value="right">Right Side</option>
                      </select>
                    </div>
                  </div>

                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={isUploadingBoard || (!boardFile && !boardUrl.trim())}
                      className="flex items-center gap-2 rounded-xl bg-cyan-500 px-5 py-2.5 text-xs font-bold text-neutral-950 hover:bg-cyan-400 transition disabled:opacity-50"
                    >
                      {isUploadingBoard ? (
                        <>
                          <RefreshCw className="h-4 w-4 animate-spin" />
                          <span>Uploading...</span>
                        </>
                      ) : (
                        <>
                          <PlusCircle className="h-4 w-4" />
                          <span>Add Track Board</span>
                        </>
                      )}
                    </button>
                  </div>
                </form>
              </div>

              {/* Existing Track Boards Grid */}
              <div className="rounded-2xl border border-white/10 bg-neutral-900/70 p-5 sm:p-6">
                <h3 className="text-sm font-bold text-white mb-4">
                  Active Track Boards ({trackBoards.length})
                </h3>
                {trackBoards.length === 0 ? (
                  <p className="py-8 text-center text-xs text-neutral-500">
                    No standalone track boards yet. Upload an image above to place boards between stations.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
                    {trackBoards.map((board, idx) => (
                      <div
                        key={board._id || idx}
                        className="overflow-hidden rounded-xl border border-white/10 bg-neutral-950"
                      >
                        <div className="relative h-36 w-full">
                          <img
                            src={optimizeCloudinaryUrl(board.imageUrl, 500)}
                            alt={board.title || 'Track board'}
                            className="h-full w-full object-cover"
                          />
                          <button
                            type="button"
                            onClick={() => handleDeleteBoard(board._id)}
                            className="absolute top-2 right-2 rounded-lg bg-black/75 p-1.5 text-rose-400 hover:bg-rose-600 hover:text-white transition"
                            title="Remove board"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                        <div className="p-3 text-xs">
                          <p className="font-semibold text-white truncate">
                            {board.title || `Track Board #${idx + 1}`}
                          </p>
                          <p className="text-[11px] text-neutral-400 truncate mt-0.5">
                            {board.caption ||
                              (board.afterStationIndex >= 0
                                ? `After Station #${board.afterStationIndex + 1}`
                                : 'Auto-placed')}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* =============================================================== */}
          {/* TAB 4: MUSIC                                                     */}
          {/* =============================================================== */}
          {activeTab === 'music' && (
            <div className="space-y-6">
              <div className="rounded-2xl border border-white/10 bg-neutral-900/70 p-5 sm:p-6">
                <h2 className="text-base font-bold text-white mb-1">Vault Background Music</h2>
                <p className="text-xs text-neutral-400 mb-5">
                  Songs uploaded here auto-play in a continuous loop everywhere inside the Vault.
                </p>

                <form onSubmit={handleUploadMusic} className="space-y-4 text-xs">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="mb-1.5 block font-medium text-neutral-300">Song Title *</label>
                      <input
                        type="text"
                        value={newTrackTitle}
                        onChange={(e) => setNewTrackTitle(e.target.value)}
                        placeholder="e.g. Soft Rain Lofi"
                        required
                        className="w-full rounded-xl border border-white/10 bg-neutral-950 px-3.5 py-2.5 text-white placeholder-neutral-600 focus:border-rose-400 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="mb-1.5 block font-medium text-neutral-300">Artist</label>
                      <input
                        type="text"
                        value={newTrackArtist}
                        onChange={(e) => setNewTrackArtist(e.target.value)}
                        placeholder="Optional"
                        className="w-full rounded-xl border border-white/10 bg-neutral-950 px-3.5 py-2.5 text-white placeholder-neutral-600 focus:border-rose-400 focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="mb-1.5 block font-medium text-neutral-300">
                        Upload Audio File (MP3, WAV, AAC)
                      </label>
                      <input
                        type="file"
                        accept="audio/*"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) {
                            setNewTrackFile(file);
                            setNewTrackUrl('');
                            if (!newTrackTitle) setNewTrackTitle(file.name.replace(/\.[^/.]+$/, ''));
                          }
                        }}
                        className="w-full rounded-xl border border-white/10 bg-neutral-950 px-3 py-2 text-neutral-400 file:mr-3 file:rounded-lg file:border-0 file:bg-rose-500/20 file:px-3 file:py-1 file:text-xs file:font-medium file:text-rose-300"
                      />
                    </div>
                    <div>
                      <label className="mb-1.5 block font-medium text-neutral-300">
                        Or Paste Audio URL
                      </label>
                      <input
                        type="url"
                        value={newTrackUrl}
                        onChange={(e) => {
                          setNewTrackUrl(e.target.value);
                          if (e.target.value) setNewTrackFile(null);
                        }}
                        placeholder="https://.../song.mp3"
                        className="w-full rounded-xl border border-white/10 bg-neutral-950 px-3.5 py-2.5 text-white placeholder-neutral-600 focus:border-rose-400 focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={isUploadingMusic || !newTrackTitle.trim() || (!newTrackFile && !newTrackUrl.trim())}
                      className="flex items-center gap-2 rounded-xl bg-rose-500 px-5 py-2.5 text-xs font-bold text-white hover:bg-rose-400 transition disabled:opacity-50"
                    >
                      {isUploadingMusic ? (
                        <>
                          <RefreshCw className="h-4 w-4 animate-spin" />
                          <span>Uploading...</span>
                        </>
                      ) : (
                        <>
                          <PlusCircle className="h-4 w-4" />
                          <span>Add Song</span>
                        </>
                      )}
                    </button>
                  </div>
                </form>
              </div>

              <div className="rounded-2xl border border-white/10 bg-neutral-900/70 p-5 sm:p-6">
                <div className="flex items-center justify-between mb-4">
                  <h3 className="text-sm font-bold text-white flex items-center gap-2">
                    <Radio className="h-4 w-4 text-rose-400" />
                    <span>Playlist Queue ({musicTracks.length})</span>
                  </h3>
                  <button
                    type="button"
                    onClick={() => loadMusicTracks()}
                    className="rounded-lg border border-white/10 px-2.5 py-1 text-xs text-neutral-300 hover:bg-white/5"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${musicLoading ? 'animate-spin' : ''}`} />
                  </button>
                </div>

                {musicTracks.length === 0 ? (
                  <p className="py-8 text-center text-xs text-neutral-500">No songs uploaded yet.</p>
                ) : (
                  <div className="space-y-2">
                    {musicTracks.map((track, idx) => {
                      const isPlaying = playingTrackId === track._id;
                      return (
                        <div
                          key={track._id || idx}
                          className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-neutral-950 px-3.5 py-2.5"
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-white truncate">
                              {idx + 1}. {track.title}
                            </p>
                            <p className="text-[11px] text-neutral-400 truncate">
                              {track.artist || 'Ambient'}
                            </p>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => togglePreviewTrack(track)}
                              className="rounded-lg border border-white/10 bg-white/5 p-2 text-neutral-200 hover:bg-white/10"
                            >
                              {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteMusic(track._id)}
                              className="rounded-lg border border-rose-500/20 bg-rose-500/10 p-2 text-rose-400 hover:bg-rose-500/20"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* =============================================================== */}
          {/* TAB 5: SETTINGS (PASSWORDS, BACKUP, ACTIVITY)                    */}
          {/* =============================================================== */}
          {activeTab === 'settings' && (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              {/* Passwords & Trigger Word */}
              <div className="rounded-2xl border border-white/10 bg-neutral-900/70 p-5 sm:p-6">
                <div className="flex items-center gap-2.5 mb-4">
                  <KeyRound className="h-4 w-4 text-amber-400" />
                  <h2 className="text-sm font-bold text-white">Vault Passwords &amp; Secret Word</h2>
                </div>

                <form onSubmit={handleUpdateCredentials} className="space-y-4 text-xs">
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="font-medium text-neutral-300">Secret Search Word</label>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText(newSecretWord || overview?.secretWord || '');
                          setCopiedTrigger(true);
                          setTimeout(() => setCopiedTrigger(false), 1800);
                        }}
                        className="flex items-center gap-1 text-[11px] text-cyan-400"
                      >
                        {copiedTrigger ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                        <span>{copiedTrigger ? 'Copied' : 'Copy'}</span>
                      </button>
                    </div>
                    <input
                      type="text"
                      value={newSecretWord}
                      onChange={(e) => setNewSecretWord(e.target.value)}
                      placeholder="e.g. cutting chai"
                      className="w-full rounded-xl border border-white/10 bg-neutral-950 px-3.5 py-2.5 text-white focus:border-cyan-400 focus:outline-none"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="mb-1.5 block font-medium text-neutral-300">New Her PIN</label>
                      <div className="relative">
                        <input
                          type={showHerPin ? 'text' : 'password'}
                          maxLength={6}
                          value={newHerPin}
                          onChange={(e) => setNewHerPin(e.target.value)}
                          placeholder="6 digits"
                          className="w-full rounded-xl border border-white/10 bg-neutral-950 px-3 py-2.5 pr-9 font-mono text-white focus:border-cyan-400 focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => setShowHerPin((s) => !s)}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-neutral-500"
                        >
                          {showHerPin ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                        </button>
                      </div>
                    </div>
                    <div>
                      <label className="mb-1.5 block font-medium text-neutral-300">New His PIN</label>
                      <div className="relative">
                        <input
                          type={showHisPin ? 'text' : 'password'}
                          maxLength={6}
                          value={newHisPin}
                          onChange={(e) => setNewHisPin(e.target.value)}
                          placeholder="6 digits"
                          className="w-full rounded-xl border border-white/10 bg-neutral-950 px-3 py-2.5 pr-9 font-mono text-white focus:border-cyan-400 focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => setShowHisPin((s) => !s)}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-neutral-500"
                        >
                          {showHisPin ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                        </button>
                      </div>
                    </div>
                  </div>

                  <button
                    type="submit"
                    className="w-full rounded-xl bg-amber-500 py-2.5 text-xs font-bold text-neutral-950 hover:bg-amber-400 transition"
                  >
                    Update Passwords
                  </button>
                </form>
              </div>

              {/* Backup & Maintenance */}
              <div className="space-y-6">
                <div className="rounded-2xl border border-white/10 bg-neutral-900/70 p-5 sm:p-6">
                  <div className="flex items-center gap-2.5 mb-4">
                    <Database className="h-4 w-4 text-cyan-400" />
                    <h2 className="text-sm font-bold text-white">Backup &amp; Restore</h2>
                  </div>

                  <div className="flex flex-col sm:flex-row gap-3 text-xs">
                    <button
                      type="button"
                      onClick={handleExportBackup}
                      className="flex flex-1 items-center justify-center gap-2 rounded-xl border border-cyan-500/30 bg-cyan-500/10 py-2.5 font-semibold text-cyan-300 hover:bg-cyan-500/20"
                    >
                      <Download className="h-4 w-4" />
                      <span>Download Backup</span>
                    </button>
                    <label className="flex flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/5 py-2.5 font-semibold text-neutral-200 hover:bg-white/10">
                      <FileUp className="h-4 w-4" />
                      <span>Restore JSON</span>
                      <input type="file" accept=".json" onChange={handleRestoreBackup} className="hidden" />
                    </label>
                  </div>

                  <div className="mt-5 border-t border-white/10 pt-4 flex items-center justify-between">
                    <span className="text-xs text-neutral-400">Reset Vault Setup (Genesis)</span>
                    <button
                      type="button"
                      onClick={() => setShowResetGenesisModal(true)}
                      className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-1.5 text-xs font-semibold text-rose-300 hover:bg-rose-500/20"
                    >
                      Reset Setup
                    </button>
                  </div>
                </div>

                {/* Compact Recent Activity */}
                <div className="rounded-2xl border border-white/10 bg-neutral-900/70 p-5 sm:p-6">
                  <div className="flex items-center justify-between mb-3">
                    <div className="flex items-center gap-2">
                      <Clock className="h-4 w-4 text-neutral-400" />
                      <h2 className="text-sm font-bold text-white">Recent Activity</h2>
                    </div>
                    <span className="text-[11px] text-neutral-500">{logs.length} events</span>
                  </div>
                  <div className="max-h-44 overflow-y-auto space-y-1.5 pr-1">
                    {logs.slice(0, 15).map((log, i) => (
                      <div
                        key={log._id || i}
                        className="flex items-center justify-between gap-2 rounded-lg bg-neutral-950 px-3 py-2 text-[11px]"
                      >
                        <span className="text-neutral-300 truncate">{log.action}</span>
                        <span className="shrink-0 text-neutral-500">{log.actor}</span>
                      </div>
                    ))}
                    {logs.length === 0 && (
                      <p className="text-xs text-neutral-500 text-center py-4">No recent activity.</p>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </main>

      {/* =================================================================== */}
      {/* MODALS                                                               */}
      {/* =================================================================== */}

      {/* Add Extra Photo to Station Modal */}
      <AnimatePresence>
        {photoTargetStation && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-md">
            <motion.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              className="w-full max-w-md rounded-2xl border border-white/15 bg-neutral-900 p-6 text-white shadow-2xl"
            >
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h3 className="text-sm font-bold">Add Extra Photo</h3>
                  <p className="text-xs text-neutral-400">
                    To "{photoTargetStation.stationTitle}" (extra photos also show between stations)
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setPhotoTargetStation(null)}
                  className="rounded-lg p-1 text-neutral-400 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <form onSubmit={handleAddExtraPhoto} className="space-y-4 text-xs">
                <div>
                  <label className="mb-1.5 block text-neutral-300">Upload Image</label>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) {
                        setExtraPhotoFile(f);
                        setExtraPhotoUrl('');
                      }
                    }}
                    className="w-full rounded-xl border border-white/10 bg-neutral-950 px-3 py-2 text-neutral-400 file:mr-3 file:rounded-lg file:border-0 file:bg-cyan-500/20 file:px-3 file:py-1 file:text-xs file:text-cyan-300"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-neutral-300">Or Image URL</label>
                  <input
                    type="url"
                    value={extraPhotoUrl}
                    onChange={(e) => {
                      setExtraPhotoUrl(e.target.value);
                      if (e.target.value) setExtraPhotoFile(null);
                    }}
                    placeholder="https://..."
                    className="w-full rounded-xl border border-white/10 bg-neutral-950 px-3.5 py-2 text-white focus:border-cyan-400 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-neutral-300">Caption (Optional)</label>
                  <input
                    type="text"
                    value={extraPhotoCaption}
                    onChange={(e) => setExtraPhotoCaption(e.target.value)}
                    placeholder="Short caption..."
                    className="w-full rounded-xl border border-white/10 bg-neutral-950 px-3.5 py-2 text-white focus:border-cyan-400 focus:outline-none"
                  />
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setPhotoTargetStation(null)}
                    className="rounded-xl border border-white/10 px-4 py-2 text-neutral-300"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isUploadingExtraPhoto || (!extraPhotoFile && !extraPhotoUrl.trim())}
                    className="rounded-xl bg-cyan-500 px-4 py-2 font-bold text-neutral-950 hover:bg-cyan-400 disabled:opacity-50"
                  >
                    {isUploadingExtraPhoto ? 'Uploading...' : 'Add Photo'}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Station Polaroid Preview Modal */}
      <AnimatePresence>
        {previewStationModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-md">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="w-full max-w-sm rounded-2xl border border-white/15 bg-neutral-900 p-5 text-white shadow-2xl"
            >
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-sm font-bold truncate">{previewStationModal.stationTitle}</h3>
                <button
                  type="button"
                  onClick={() => setPreviewStationModal(null)}
                  className="rounded-lg p-1 text-neutral-400 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div
                onClick={() => setModalPolaroidFlipped((f) => !f)}
                className="cursor-pointer rounded-xl bg-[#FAF7F2] p-3 text-neutral-900 shadow-lg"
              >
                {!modalPolaroidFlipped ? (
                  <>
                    <div className="aspect-square w-full overflow-hidden rounded-lg bg-neutral-200">
                      {previewStationModal.assets?.[0]?.url ? (
                        <img
                          src={optimizeCloudinaryUrl(previewStationModal.assets[0].url, 700)}
                          alt={previewStationModal.stationTitle}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="flex h-full items-center justify-center text-neutral-400">
                          <ImageIcon className="h-10 w-10" />
                        </div>
                      )}
                    </div>
                    <p className="mt-2.5 text-center text-xs text-neutral-700">
                      {previewStationModal.assets?.[0]?.caption || 'Tap to read secret letter'}
                    </p>
                  </>
                ) : (
                  <div className="flex min-h-[260px] flex-col justify-between p-2">
                    <div>
                      <div className="flex items-center justify-between border-b border-rose-200 pb-2 mb-3">
                        <span className="text-[10px] font-bold uppercase text-rose-500">Secret Note</span>
                        <Heart className="h-3.5 w-3.5 fill-rose-500 text-rose-500" />
                      </div>
                      <p className="text-xs italic leading-relaxed text-neutral-800 whitespace-pre-wrap">
                        {previewStationModal.secretLetter || 'No secret letter written.'}
                      </p>
                    </div>
                    <p className="text-center text-[10px] text-neutral-400">Tap to flip back</p>
                  </div>
                )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Delete Station Confirmation */}
      <AnimatePresence>
        {stationToDelete && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-md">
            <motion.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              className="w-full max-w-sm rounded-2xl border border-rose-500/30 bg-neutral-900 p-6 text-white shadow-2xl"
            >
              <h3 className="text-sm font-bold mb-2">Delete Station?</h3>
              <p className="text-xs text-neutral-300">
                Delete <strong>"{stationToDelete.stationTitle}"</strong> and its photos?
              </p>
              <div className="mt-5 flex justify-end gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => setStationToDelete(null)}
                  className="rounded-xl border border-white/10 px-4 py-2 text-neutral-300"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={confirmDeleteStation}
                  className="rounded-xl bg-rose-600 px-4 py-2 font-bold text-white hover:bg-rose-500"
                >
                  Delete
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Purge All Confirmation */}
      <AnimatePresence>
        {showPurgeModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-md">
            <motion.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              className="w-full max-w-sm rounded-2xl border border-rose-500/30 bg-neutral-900 p-6 text-white shadow-2xl"
            >
              <h3 className="text-sm font-bold mb-2">Clear All Stations?</h3>
              <p className="text-xs text-neutral-300">
                This deletes all stations from the database so you can start completely fresh.
              </p>
              <div className="mt-5 flex justify-end gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => setShowPurgeModal(false)}
                  className="rounded-xl border border-white/10 px-4 py-2 text-neutral-300"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={isPurging}
                  onClick={handlePurgeAllStations}
                  className="rounded-xl bg-rose-600 px-4 py-2 font-bold text-white hover:bg-rose-500 disabled:opacity-50"
                >
                  {isPurging ? 'Clearing...' : 'Clear All'}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Reset Genesis Confirmation */}
      <AnimatePresence>
        {showResetGenesisModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-md">
            <motion.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              className="w-full max-w-sm rounded-2xl border border-rose-500/30 bg-neutral-900 p-6 text-white shadow-2xl"
            >
              <h3 className="text-sm font-bold mb-2">Reset Initial Setup?</h3>
              <p className="text-xs text-neutral-300">
                You will need to re-enter your master password, secret word, and partner PINs on next login.
              </p>
              <div className="mt-5 flex justify-end gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => setShowResetGenesisModal(false)}
                  className="rounded-xl border border-white/10 px-4 py-2 text-neutral-300"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleResetToGenesis}
                  className="rounded-xl bg-rose-600 px-4 py-2 font-bold text-white hover:bg-rose-500"
                >
                  Confirm Reset
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
};

export default AdminDashboard;
