import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { DEFAULT_SCENE } from '../assets.js';

// The full-page backdrop. Like the character select screen, it shows the
// selected character's homeland and crossfades when the selection changes.
// Pages call useScene(url) to set it; null falls back to the key art.

const SceneContext = createContext(() => {});

export function useScene(src) {
  const set = useContext(SceneContext);
  useEffect(() => {
    set(src || null);
    return () => set(null);
  }, [src, set]);
}

function Backdrop({ src }) {
  const [layers, setLayers] = useState([]);
  const seq = useRef(0);

  useEffect(() => {
    let live = true;
    const img = new Image();
    const show = () => {
      if (!live) return;
      const id = ++seq.current;
      setLayers((prev) => [...prev.slice(-1), { src, id }]);
      // Drop the old layer once the new one has faded in.
      setTimeout(() => live && setLayers((prev) => prev.filter((l) => l.id >= id)), 1400);
    };
    img.onload = show;
    img.onerror = show;
    img.src = src;
    return () => { live = false; };
  }, [src]);

  return (
    <div className="scene" aria-hidden="true">
      {layers.map((l) => <div key={l.id} className="scene-layer" style={{ backgroundImage: `url("${l.src}")` }} />)}
      <div className="scene-fog fog-a" />
      <div className="scene-fog fog-b" />
      <div className="scene-shade" />
    </div>
  );
}

export function SceneProvider({ children }) {
  const [src, setSrc] = useState(null);
  return (
    <SceneContext.Provider value={setSrc}>
      <Backdrop src={src || DEFAULT_SCENE} />
      {children}
    </SceneContext.Provider>
  );
}
