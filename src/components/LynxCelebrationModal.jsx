import React, { useEffect, useRef, useState } from 'react';
import { Camera, Check, Download, Share2, Sparkles, Trash2, X } from 'lucide-react';
import { apiFetch } from '../firebase.js';
import { getPersistentGuestId } from '../utils/guestStorage.js';
import {
  generateLynxCard,
  loadImageFromDataUrl,
  prepareSelfieBase64,
  shareOrDownloadPostal,
} from '../utils/shareCard.js';
import { trackEvent } from '../utils/analytics.js';
import { getWhatsAppHref } from './ViralShareAndDuel.jsx';

const DAILY_AVATAR_CACHE_KEY = 'voltinha_lynx_ai_avatar_v1';

function getLisbonDayKey() {
  try {
    return new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Lisbon' });
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

function loadCachedDailyAvatar() {
  try {
    const raw = localStorage.getItem(DAILY_AVATAR_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed?.date === getLisbonDayKey() && typeof parsed?.dataUrl === 'string') {
      return parsed.dataUrl;
    }
  } catch {}
  return null;
}

function saveCachedDailyAvatar(dataUrl) {
  try {
    localStorage.setItem(
      DAILY_AVATAR_CACHE_KEY,
      JSON.stringify({ date: getLisbonDayKey(), dataUrl })
    );
  } catch {}
}

export default function LynxCelebrationModal({
  open,
  journey,
  category = '',
  playerName = '',
  avatarId = 'vespa',
  onClose,
}) {
  const [card, setCard] = useState(null);
  const [loading, setLoading] = useState(false);
  const [generatingAvatar, setGeneratingAvatar] = useState(false);
  const [aiAvatarImg, setAiAvatarImg] = useState(null);
  const [usedToday, setUsedToday] = useState(() => Boolean(loadCachedDailyAvatar()));
  const [selfieError, setSelfieError] = useState('');
  const [shareStatus, setShareStatus] = useState('');
  const fileInputRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const cachedUrl = loadCachedDailyAvatar();
    if (cachedUrl) {
      setUsedToday(true);
      if (!aiAvatarImg) {
        loadImageFromDataUrl(cachedUrl)
          .then((img) => setAiAvatarImg(img))
          .catch(() => {});
      }
    }
    const onKey = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  useEffect(() => {
    if (!open) return undefined;
    let active = true;
    setLoading(true);
    setShareStatus('');
    generateLynxCard({
      journey,
      category,
      playerName,
      avatarId,
      aiAvatarImg,
    })
      .then((res) => {
        if (active) setCard(res);
      })
      .catch((err) => {
        console.error('[LynxCelebrationModal] card error:', err);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [open, journey?.id, journey?.number, category, playerName, avatarId, aiAvatarImg]);

  if (!open) return null;

  const numStr = String(journey?.number || 1).padStart(3, '0');
  const shareText = `🐆 Avistei um Lince-ibérico (+100 km) na Voltinha #${numStr}!\nCategoria: ${category || 'Resposta raríssima'}\nConsegues fazer melhor? 👇\nhttps://voltinha.pt`;

  async function handleFileChange(e) {
    const file = e.target.files?.[0];
    if (!file || usedToday) return;
    setSelfieError('');
    setGeneratingAvatar(true);
    try {
      const { imageBase64, mimeType } = await prepareSelfieBase64(file, 512);
      const res = await apiFetch('/api/lynx-avatar', {
        method: 'POST',
        body: JSON.stringify({
          imageBase64,
          mimeType,
          guestId: getPersistentGuestId(),
        }),
      });
      if (!res?.dataUrl) {
        throw new Error('Sem resposta de imagem.');
      }
      saveCachedDailyAvatar(res.dataUrl);
      setUsedToday(true);
      const img = await loadImageFromDataUrl(res.dataUrl);
      setAiAvatarImg(img);
      trackEvent('lynx_card_ai_avatar_created', { journey_id: journey?.id });
    } catch (err) {
      const msg = err?.message || 'Não foi possível criar o boneco agora. Tenta outra foto.';
      if (msg.includes('Já criaste')) setUsedToday(true);
      setSelfieError(msg);
    } finally {
      setGeneratingAvatar(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }

  async function handleShare() {
    if (!card?.blob) return;
    trackEvent('lynx_card_shared', {
      journey_id: journey?.id,
      has_ai_avatar: Boolean(aiAvatarImg),
    });
    const outcome = await shareOrDownloadPostal({
      blob: card.blob,
      fileName: card.fileName,
      shareText,
      shareUrl: 'https://voltinha.pt',
    });
    if (outcome === 'shared') {
      setShareStatus('Partilhado!');
    } else if (outcome === 'downloaded') {
      setShareStatus('Cartão guardado! A abrir WhatsApp…');
      window.open(getWhatsAppHref(shareText), '_blank', 'noopener,noreferrer');
    }
  }

  function handleDownload() {
    if (!card?.blob) return;
    const url = URL.createObjectURL(card.blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = card.fileName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    setShareStatus('Guardado na galeria!');
  }

  return (
    <div
      className="modal-backdrop lynx-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="lynx-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
    >
      <div className="modal-card lynx-modal-card">
        <button
          type="button"
          className="modal-close-x"
          onClick={onClose}
          aria-label="Fechar cartão do Lince"
        >
          <X size={20} />
        </button>

        <div className="lynx-modal-head">
          <span className="lynx-kicker">+100 KM · PRIMEIRO LINCE DO DIA</span>
          <h2 id="lynx-modal-title" className="lynx-modal-title">
            Apanhaste o Lince-ibérico!
          </h2>
          <p className="lynx-modal-sub">
            Sem spoilers da resposta — partilha no WhatsApp ou cria o teu boneco 16-bit (1 por dia).
          </p>
        </div>

        <div className="lynx-card-preview-wrap">
          {card?.dataUrl ? (
            <img
              src={card.dataUrl}
              alt="Cartão Colecionador Lince-ibérico 100 km"
              className="lynx-card-preview-img"
            />
          ) : (
            <div className="lynx-card-placeholder">
              A desenhar o teu cartão do Lince…
            </div>
          )}
          {(generatingAvatar || (loading && card?.dataUrl)) && (
            <div className="lynx-card-updating">
              {generatingAvatar ? 'A desenhar o teu boneco 16-bit…' : 'A atualizar cartão…'}
            </div>
          )}
        </div>

        <div className="lynx-primary-row">
          <button
            type="button"
            className="btn btn-whatsapp lynx-action-btn"
            onClick={handleShare}
            disabled={!card?.blob || generatingAvatar}
          >
            <Share2 size={16} />
            Partilhar
          </button>
          <button
            type="button"
            className="btn btn-primary lynx-continue-cta"
            onClick={onClose}
          >
            Continuar →
          </button>
        </div>

        <div className="lynx-selfie-row">
          <input
            ref={fileInputRef}
            id="lynx-selfie-input"
            type="file"
            accept="image/*"
            onChange={handleFileChange}
            style={{ display: 'none' }}
          />
          <button
            type="button"
            className="btn btn-secondary lynx-selfie-btn"
            onClick={() => !usedToday && fileInputRef.current?.click()}
            disabled={generatingAvatar || usedToday}
          >
            {generatingAvatar ? (
              <Sparkles size={16} />
            ) : usedToday ? (
              <Check size={16} />
            ) : (
              <Camera size={16} />
            )}
            {generatingAvatar
              ? 'A criar boneco…'
              : usedToday
                ? 'Boneco 16-bit criado ✓'
                : 'Criar boneco 16-bit (1/dia)'}
          </button>
          {aiAvatarImg && !generatingAvatar && (
            <button
              type="button"
              className="lynx-remove-photo-btn"
              onClick={() => setAiAvatarImg(null)}
              title="Mostrar veículo em vez do boneco"
              aria-label="Mostrar veículo em vez do boneco"
            >
              <Trash2 size={16} />
            </button>
          )}
        </div>

        <div className="lynx-secondary-links">
          <button
            type="button"
            className="text-link-btn"
            onClick={handleDownload}
            disabled={!card?.blob || generatingAvatar}
          >
            <Download size={14} />
            Guardar PNG
          </button>
          <span className="lynx-privacy-note" style={{ margin: 0 }}>
            Foto nunca guardada
          </span>
        </div>
        {selfieError && <p className="lynx-error-note">{selfieError}</p>}
        {shareStatus && <div className="lynx-status-msg">{shareStatus}</div>}
      </div>
    </div>
  );
}
