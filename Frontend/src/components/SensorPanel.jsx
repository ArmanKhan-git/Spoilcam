import { useEffect, useRef, useState } from "react";
import { Thermometer, Wind, ChevronDown, Upload } from "lucide-react";

function Toggle({ checked, onChange, label }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      className={`toggle ${checked ? "is-on" : ""}`}
      onClick={() => onChange(!checked)}
    >
      <span className="toggle-knob" />
    </button>
  );
}

function Num({ label, value, onChange, placeholder, step = "any" }) {
  return (
    <label className="field">
      <span>{label}</span>
      <input type="number" inputMode="decimal" step={step} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}

export function ThermalSensor({ ir, setIr, onToggle }) {
  const ref = useRef(null);
  const [preview, setPreview] = useState(null);
  useEffect(() => {
    if (!ir.file) return setPreview(null);
    const url = URL.createObjectURL(ir.file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [ir.file]);

  const pick = (file) => {
    if (!file) return;
    const m = file.name.match(/_(\d+(?:\.\d+)?)C_(\d+(?:\.\d+)?)C\./i);
    setIr((s) => ({ ...s, file, ...(m ? { tmin: m[1], tmax: m[2] } : {}) }));
  };

  return (
    <div className={`sensor ${ir.enabled ? "is-on" : ""}`}>
      <div className="sensor-head">
        <span className="sensor-icon thermal"><Thermometer size={18} /></span>
        <div className="sensor-title">
          <b>Thermal camera</b>
          <small>Heat map + surface temperature · biggest accuracy boost</small>
        </div>
        <Toggle checked={ir.enabled} onChange={onToggle} label="Use thermal camera" />
      </div>
      {ir.enabled && (
        <div className="sensor-body">
          <input ref={ref} type="file" accept="image/*" hidden onChange={(e) => { pick(e.target.files[0]); e.target.value = ""; }} />
          <button type="button" className="ir-drop" onClick={() => ref.current?.click()}>
            {preview ? <img src={preview} alt="Thermal image" /> : <Upload size={20} />}
            <span>{ir.file ? ir.file.name : "Upload a thermal image"}</span>
          </button>
          <div className="grid2">
            <Num label="Min temp (°C)" step="0.1" value={ir.tmin} placeholder="e.g. 29.1" onChange={(v) => setIr((s) => ({ ...s, tmin: v }))} />
            <Num label="Max temp (°C)" step="0.1" value={ir.tmax} placeholder="e.g. 31.1" onChange={(v) => setIr((s) => ({ ...s, tmax: v }))} />
          </div>
          <p className="hint">File names like <code>…_29.1C_31.1C.jpg</code> fill the temperatures automatically.</p>
        </div>
      )}
    </div>
  );
}

export function GasSensor({ gas, setGas, onToggle }) {
  const set = (k) => (v) => setGas((s) => ({ ...s, [k]: v }));
  return (
    <div className={`sensor ${gas.enabled ? "is-on" : ""}`}>
      <div className="sensor-head">
        <span className="sensor-icon gas"><Wind size={18} /></span>
        <div className="sensor-title">
          <b>Methane sensor (MQ-4)</b>
          <small>One gas reading near the produce</small>
        </div>
        <Toggle checked={gas.enabled} onChange={onToggle} label="Use methane sensor" />
      </div>
      {gas.enabled && (
        <div className="sensor-body">
          <div className="grid2">
            <Num label="ADC" value={gas.adc} placeholder="e.g. 96" onChange={set("adc")} />
            <Num label="Rs (kΩ)" value={gas.rs} placeholder="e.g. 96.56" onChange={set("rs")} />
            <Num label="Rs/R0" value={gas.rs_r0} placeholder="e.g. 1.39" onChange={set("rs_r0")} />
            <Num label="Methane (ppm)" value={gas.methane_ppm} placeholder="e.g. 18.44" onChange={set("methane_ppm")} />
          </div>
        </div>
      )}
    </div>
  );
}

export function Advanced({ open, setOpen, activeCount, children }) {
  return (
    <div className={`advanced ${open ? "is-open" : ""}`}>
      <button type="button" className="advanced-head" onClick={() => setOpen(!open)} aria-expanded={open}>
        <span>
          <b>Extra sensors</b>
          <small>{activeCount ? `${activeCount} on` : "Optional · for IoT hardware"}</small>
        </span>
        <ChevronDown size={18} className="chev" />
      </button>
      {open && <div className="advanced-body">{children}</div>}
    </div>
  );
}
