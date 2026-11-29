import { useRef, useState } from "react";
import { Camera, ImagePlus, X, Trash2 } from "lucide-react";

export default function PhotoPicker({ photos, maxViews, onAdd, onRemove, onClear, scanning }) {
  const [drag, setDrag] = useState(false);
  const pickRef = useRef(null);
  const camRef = useRef(null);
  const full = photos.length >= maxViews;

  const handleFiles = async (input) => {
    if (input.files?.length) await onAdd(input.files);
    input.value = "";
  };

  const dragProps = {
    onDragEnter: (e) => { e.preventDefault(); setDrag(true); },
    onDragOver: (e) => { e.preventDefault(); setDrag(true); },
    onDragLeave: (e) => { e.preventDefault(); setDrag(false); },
    onDrop: (e) => { e.preventDefault(); setDrag(false); onAdd(e.dataTransfer.files); },
  };

  return (
    <div className={`dropzone ${drag ? "is-drag" : ""} ${photos.length ? "has-photos" : ""}`} {...dragProps}>
      <input ref={pickRef} type="file" accept="image/*" multiple hidden onChange={(e) => handleFiles(e.target)} />
      <input ref={camRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => handleFiles(e.target)} />

      {photos.length === 0 ? (
        <button type="button" className="drop-empty" onClick={() => pickRef.current?.click()}>
          <span className="drop-icon">
            <ImagePlus size={28} />
          </span>
          <span className="drop-title">Drop photos here or tap to upload</span>
          <span className="drop-sub">1–{maxViews} photos of the <b>same</b> fruit or vegetable, from different sides</span>
        </button>
      ) : (
        <ul className="thumbs" aria-label="Selected photos">
          {photos.map((p, i) => (
            <li key={p.url} className={`thumb ${scanning ? "is-scanning" : ""}`}>
              <img src={p.url} alt={`Photo ${i + 1}`} />
              <span className="thumb-tag">{i + 1}</span>
              <button type="button" className="thumb-remove" aria-label={`Remove photo ${i + 1}`} onClick={() => onRemove(i)}>
                <X size={14} strokeWidth={3} />
              </button>
              {scanning && <span className="scanline" />}
            </li>
          ))}
          {!full && (
            <li>
              <button type="button" className="thumb-add" onClick={() => pickRef.current?.click()} aria-label="Add more photos">
                <ImagePlus size={22} />
                <span>Add</span>
              </button>
            </li>
          )}
        </ul>
      )}

      <div className="drop-actions">
        <button type="button" className="btn btn-soft camera-only" disabled={full} onClick={() => camRef.current?.click()}>
          <Camera size={16} /> Take photo
        </button>
        <button type="button" className="btn btn-soft" disabled={full} onClick={() => pickRef.current?.click()}>
          <ImagePlus size={16} /> {photos.length ? "Add more" : "Choose photos"}
        </button>
        {photos.length > 0 && (
          <button type="button" className="btn btn-ghost" onClick={onClear}>
            <Trash2 size={15} /> Clear
          </button>
        )}
        <span className="drop-count">{photos.length}/{maxViews}</span>
      </div>
    </div>
  );
}
