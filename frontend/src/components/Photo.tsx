import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Camera, Pencil, Trash2, X } from 'lucide-react';
import type { PercentCrop } from 'react-image-crop';
import { api } from '../lib/api';
import { loadPhoto, PHOTO_ACCEPT, preparePhoto, type PreparedPhoto } from '../lib/image';
import type { PhotoOwner } from '../lib/types';
import { Modal } from './Modal';
import { PhotoCropDialog } from './PhotoCropDialog';
import { useToast } from './Toast';

const NOUN: Record<PhotoOwner, string> = { points: 'słupa', cabinets: 'szafy' };

type Props = { owner: PhotoOwner } & (
  | { item: { id: string; photoKey: string | null } }
  /**
   * Nowy obiekt nie ma jeszcze id (a klucz w R2 go wymaga): zdjęcie czeka w przeglądarce,
   * a formularz wysyła je po zapisie (uploadPhoto).
   */
  | { item: null; staged: PreparedPhoto | null; onStage: (p: PreparedPhoto) => void }
);

/** Sekcja zdjęcia słupa lub szafy: miniatura (wycinek), „Kliknij, aby powiększyć” otwiera całe zdjęcie, ołówek je zmienia. */
export function Photo(props: Props) {
  const { owner, item } = props;
  const staged = item ? null : props.staged;
  const qc = useQueryClient();
  const toast = useToast();
  const input = useRef<HTMLInputElement>(null);
  /** Wybrany plik czekający na zaznaczenie miniatury. */
  const [pending, setPending] = useState<{ bitmap: ImageBitmap; url: string } | null>(null);
  const [viewing, setViewing] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);

  // Linki są podpisane na dobę, więc nie ma sensu pytać o nie częściej.
  const photo = useQuery({
    queryKey: ['photo', owner, item?.id, item?.photoKey],
    queryFn: () => api.photo(owner, item!.id),
    enabled: !!item?.photoKey,
    staleTime: 6 * 60 * 60_000,
  });

  // Podgląd zdjęcia czekającego na zapis obiektu.
  const [stagedUrls, setStagedUrls] = useState<{ url: string; thumbUrl: string } | null>(null);
  useEffect(() => {
    if (!staged) return setStagedUrls(null);
    const urls = { url: URL.createObjectURL(staged.full), thumbUrl: URL.createObjectURL(staged.thumb) };
    setStagedUrls(urls);
    return () => Object.values(urls).forEach(URL.revokeObjectURL);
  }, [staged]);

  const process = useMutation({
    mutationFn: async ({ bitmap, crop }: { bitmap: ImageBitmap; crop: PercentCrop }) => {
      const prepared = await preparePhoto(bitmap, crop);
      if ('onStage' in props) return props.onStage(prepared);
      if (!item) return;
      const saved = await api.uploadPhoto(owner, item.id, prepared.full, prepared.thumb);
      qc.setQueryData(['photo', owner, item.id, saved.photoKey], { url: saved.url, thumbUrl: saved.thumbUrl });
      // Bez pobierania całej listy (słupy to 5 MB): podmieniamy tylko ten jeden obiekt.
      qc.setQueryData<{ id: string }[]>([owner], (list) =>
        list?.map((x) => (x.id === item.id ? { ...x, photoKey: saved.photoKey } : x)),
      );
      toast(item.photoKey ? 'Zmieniono zdjęcie' : 'Dodano zdjęcie');
    },
    onError: (err) => toast(err.message, 'red'),
  });

  const remove = useMutation({
    mutationFn: async () => {
      if (!item) return;
      await api.deletePhoto(owner, item.id);
      qc.setQueryData<{ id: string }[]>([owner], (list) => list?.map((x) => (x.id === item.id ? { ...x, photoKey: null } : x)));
      toast('Usunięto zdjęcie');
    },
    onError: (err) => toast(err.message, 'red'),
    onSettled: () => setConfirmRemove(false),
  });

  const pick = () => input.current?.click();
  const closeCrop = () => {
    if (pending) URL.revokeObjectURL(pending.url);
    setPending(null);
  };

  const urls = item ? photo.data : stagedUrls;
  const busy = process.isPending || remove.isPending;

  const dialogs = (
    <>
      <input
        ref={input}
        type="file"
        accept={PHOTO_ACCEPT}
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = ''; // ten sam plik drugi raz też ma wywołać onChange
          if (file)
            loadPhoto(file).then(
              (bitmap) => setPending({ bitmap, url: URL.createObjectURL(file) }),
              (err: Error) => toast(err.message, 'red'),
            );
        }}
      />
      {pending && (
        <PhotoCropDialog
          src={pending.url}
          onCancel={() => {
            pending.bitmap.close();
            closeCrop();
          }}
          onConfirm={(crop) => {
            process.mutate({ bitmap: pending.bitmap, crop });
            closeCrop();
          }}
        />
      )}
      {viewing && urls?.url && <PhotoViewer url={urls.url} label={`Zdjęcie ${NOUN[owner]}`} onClose={() => setViewing(false)} />}
    </>
  );

  if (!(item ? item.photoKey : staged) && !busy)
    return (
      <>
        <button type="button" className="photo-empty" onClick={pick}>
          <Camera size={14} strokeWidth={1.75} />
          Dodaj zdjęcie {NOUN[owner]}
        </button>
        {dialogs}
      </>
    );

  const status = remove.isPending
    ? 'Usuwanie…'
    : busy
    ? item
      ? 'Wysyłanie…'
      : 'Przygotowywanie…'
    : item && photo.isLoading
      ? 'Wczytywanie…'
      : item && photo.isError
        ? 'Nie udało się wczytać zdjęcia'
        : item
          ? 'Kliknij, aby powiększyć'
          : 'Kliknij, aby powiększyć · wyśle się po zapisaniu';
  return (
    <div className="photo-row">
      <button type="button" className="photo-row-open" onClick={() => setViewing(true)} disabled={!urls?.url || busy}>
        <span className="photo-row-thumb">{urls?.thumbUrl && !busy && <img src={urls.thumbUrl} alt="" />}</span>
        <span className="photo-row-label">{status}</span>
      </button>
      <button
        type="button"
        className="btn btn-ghost btn-icon btn-sm"
        onClick={pick}
        disabled={busy}
        aria-label="Zmień zdjęcie"
        title="Zmień zdjęcie"
      >
        <Pencil size={14} strokeWidth={1.75} />
      </button>
      {item &&
        (confirmRemove ? (
          <button
            type="button"
            className="btn btn-danger btn-sm"
            onClick={() => remove.mutate()}
            disabled={busy}
            autoFocus
            // klik obok = rezygnacja
            onBlur={() => !remove.isPending && setConfirmRemove(false)}
          >
            Usuń zdjęcie
          </button>
        ) : (
          <button
            type="button"
            className="btn btn-ghost btn-icon btn-sm"
            onClick={() => setConfirmRemove(true)}
            disabled={busy}
            aria-label="Usuń zdjęcie"
            title="Usuń zdjęcie"
          >
            <Trash2 size={14} strokeWidth={1.75} />
          </button>
        ))}
      {dialogs}
    </div>
  );
}

/** Całe zdjęcie w oknie: tak duże, jak pozwala ekran. `fullscreen` (skaner) zajmuje cały ekran telefonu. */
export function PhotoViewer({ url, label, fullscreen, onClose }: { url: string; label: string; fullscreen?: boolean; onClose: () => void }) {
  return (
    <Modal label={label} className={fullscreen ? 'photo-viewer photo-viewer-full' : 'photo-viewer'} closeOnBackdrop onClose={onClose}>
      <img src={url} alt={label} />
      <button type="button" className="btn btn-secondary btn-icon btn-sm photo-viewer-close" onClick={onClose} aria-label="Zamknij">
        <X size={16} strokeWidth={1.75} />
      </button>
    </Modal>
  );
}
