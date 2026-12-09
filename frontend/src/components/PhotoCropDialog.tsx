import { useState } from 'react';
import ReactCrop, { type PercentCrop } from 'react-image-crop';
import 'react-image-crop/dist/ReactCrop.css';
import { Modal } from './Modal';

interface Props {
  /** Link do pliku (URL.createObjectURL). */
  src: string;
  onCancel: () => void;
  /** Wycinek w procentach zdjęcia (niezależnie od rozmiaru na ekranie). */
  onConfirm: (crop: PercentCrop) => void;
}

/** Wybór fragmentu na miniaturę: dowolny prostokąt. Całe zdjęcie zapisuje się i tak. */
export function PhotoCropDialog({ src, onCancel, onConfirm }: Props) {
  const [crop, setCrop] = useState<PercentCrop>({ unit: '%', x: 10, y: 10, width: 80, height: 80 });

  return (
    <Modal label="Wybór miniatury" className="crop-dialog" onClose={onCancel}>
      <div className="modal-head">Zaznacz fragment na miniaturę</div>
      <div className="crop-dialog-area">
        <ReactCrop crop={crop} onChange={(_, percent) => setCrop(percent)} keepSelection ruleOfThirds>
          <img src={src} alt="Wybrane zdjęcie" className="crop-dialog-img" />
        </ReactCrop>
      </div>
      <div className="modal-foot">
        <span className="modal-foot-hint">Całe zdjęcie też zostanie zapisane</span>
        <button type="button" className="btn btn-secondary btn-sm" onClick={onCancel}>
          Anuluj
        </button>
        <button
          type="button"
          className="btn btn-primary btn-sm"
          disabled={!crop.width || !crop.height}
          onClick={() => onConfirm(crop)}
        >
          Zapisz zdjęcie
        </button>
      </div>
    </Modal>
  );
}
