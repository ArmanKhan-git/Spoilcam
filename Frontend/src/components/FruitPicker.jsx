import { Sparkles } from "lucide-react";
import { emojiFor } from "../utils";

export default function FruitPicker({ fruits, value, onChange }) {
  return (
    <div className="fruit-picker" role="radiogroup" aria-label="Which produce is it?">
      <button
        type="button"
        role="radio"
        aria-checked={!value}
        className={`fruit-chip ${!value ? "is-active" : ""}`}
        onClick={() => onChange("")}
      >
        <Sparkles size={16} /> Auto-detect
      </button>
      {fruits.map((f) => (
        <button
          key={f}
          type="button"
          role="radio"
          aria-checked={value === f}
          className={`fruit-chip ${value === f ? "is-active" : ""}`}
          onClick={() => onChange(f)}
        >
          <span className="fruit-emoji" aria-hidden="true">{emojiFor(f)}</span> {f}
        </button>
      ))}
    </div>
  );
}
