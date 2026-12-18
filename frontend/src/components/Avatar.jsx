import { useAnimations, useGLTF, Html } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import React, { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { motion, AnimatePresence } from "framer-motion";
import { useChat } from "../hooks/useChat";

/* --------------------- Smoothness config (tweak here) --------------------- */
const BLEND = {
  // Animation weights
  idleFloor: 0.42,          // Idle never goes below this while talking
  talkRiseHalfLife: 0.09,   // seconds — how fast Talk weight rises
  talkFallHalfLife: 0.20,   // seconds — how fast Talk weight falls
  idleRiseHalfLife: 0.16,   // how fast Idle returns to 1 after talking
  idleFallHalfLife: 0.10,   // how fast Idle falls when talking starts
  speakSustainMs: 140,      // keep "speaking" true this long after audio ends

  // Lipsync
  visemeBlendIn: 0.30,
  decayWhileSpeaking: 0.20,
  decayWhenSilent: 0.55,
  visemeClamp: 0.90,
  globalIntensity: 0.60,
};

function expLerp(current, target, halfLife, dt) {
  // Exponential approach; reaches halfway to target every `halfLife` seconds.
  if (halfLife <= 0) return target;
  const alpha = 1 - Math.pow(0.5, dt / halfLife);
  return THREE.MathUtils.lerp(current, target, alpha);
}

export function Avatar(props) {
  const { nodes, scene } = useGLTF("/models/UPDryan.glb");
  const { animations: idleRaw } = useGLTF("/models/IdleRyan.glb");
  const { animations: talkRaw } = useGLTF("/models/Ryantalk.glb");

  const group = useRef();
  const { message, onMessagePlayed } = useChat();

  /* ---------------- Bones + clip sanitation ---------------- */
  const boneSet = useMemo(() => {
    const set = new Set();
    scene.traverse((o) => o.isBone && set.add(o.name));
    return set;
  }, [scene]);

  const sanitizeClip = (clip) => {
    if (!clip) return null;
    const tracks = [];
    for (const t of clip.tracks) {
      const [rawPath, property] = t.name.split(/\.(.+)/);
      const nodeName = rawPath.split("/").pop().split("|").pop();
      if (!boneSet.has(nodeName)) continue;
      if (nodeName === "Hips" && property === "position") continue; // no root drift
      if (property === "scale") continue;
      const cloned = t.clone();
      cloned.name = `${nodeName}.${property}`;
      if (property === "quaternion" && cloned.setInterpolation)
        cloned.setInterpolation(THREE.InterpolateLinear);
      tracks.push(cloned);
    }
    return new THREE.AnimationClip(clip.name, clip.duration, tracks);
  };

  const animations = useMemo(() => {
    const idle = sanitizeClip(idleRaw?.[0]);
    const talk = sanitizeClip(talkRaw?.[0]);
    if (idle) idle.name = "Idle";
    if (talk) talk.name = "Talking1";
    return [idle, talk].filter(Boolean);
  }, [idleRaw, talkRaw, boneSet]);

  // Bind animations to the skeleton root you used before
  const { actions, mixer } = useAnimations(animations, nodes.Hips);
  const IDLE = "Idle";
  const TALK = "Talking1";

  /* ---------------- Lipsync state ---------------- */
  const [audio, setAudio] = useState(null);
  const [lastMessageId, setLastMessageId] = useState(null);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const lipsyncFrames = useRef([]);
  const prevViseme = useRef("viseme_sil");
  const speakUntilTs = useRef(0); // hysteresis end time (ms, Date.now)

  const visemeRef = useRef({
    head: nodes.Wolf3D_Head,
    teeth: nodes.Wolf3D_Teeth,
    dict: nodes.Wolf3D_Head?.morphTargetDictionary || null,
    inflHead: nodes.Wolf3D_Head?.morphTargetInfluences || null,
    inflTeeth: nodes.Wolf3D_Teeth?.morphTargetInfluences || null,
  });

  /* Morphs on */
  useEffect(() => {
    scene.traverse((o) => {
      if (o.isSkinnedMesh) {
        o.material.morphTargets = true;
        o.material.needsUpdate = true;
        o.geometry.attributes.position.needsUpdate = true;
      }
    });
  }, [scene]);

  /* Always keep both actions playing; control by weights only */
  const weightsInited = useRef(false);
  useEffect(() => {
    if (!actions) return;
    const idle = actions[IDLE];
    const talk = actions[TALK];
    if (!idle) return;

    idle.reset();
    idle.loop = THREE.LoopRepeat;
    idle.enabled = true;
    idle.play();
    idle.setEffectiveWeight(1);
    idle.setEffectiveTimeScale(1);

    if (talk) {
      talk.reset();
      talk.loop = THREE.LoopRepeat;
      talk.enabled = true;
      talk.play();
      talk.setEffectiveWeight(0);
      talk.setEffectiveTimeScale(1);
    }
    weightsInited.current = true;
  }, [actions]);

  /* Message handler */
  useEffect(() => {
    if (!message) return;
    const id = message.id || message.timestamp || JSON.stringify(message);
    if (id === lastMessageId) return;

    setLastMessageId(id);

    if (audio) {
      audio.pause();
      setAudio(null);
    }

    let frames = [];
    if (Array.isArray(message.lipsync) && message.lipsync.length) {
      frames = message.lipsync.map((f, i, arr) => ({
        start: f.time ?? f.start,
        end: arr[i + 1]?.time ?? f.end ?? (f.time ?? f.start) + 0.12,
        value: f.value,
      }));
    }
    lipsyncFrames.current = frames;

    if (message.audio) {
      const a = new Audio("data:audio/mp3;base64," + message.audio);
      setAudio(a);

      a.onplay = () => {
        setIsSpeaking(true);
        // while playing, keep extending sustain window
        const tick = () => {
          if (!a.paused && !a.ended) {
            speakUntilTs.current = Date.now() + BLEND.speakSustainMs;
            requestAnimationFrame(tick);
          }
        };
        tick();
        console.log("🔊 Audio started");
      };

      a.onended = () => {
        // we do not flip isSpeaking immediately; hysteresis handles soft landing
        onMessagePlayed?.();
        setAudio(null);
      };

      a.play().catch((e) => console.error("Audio play failed:", e));
    } else {
      // No audio; emulate a short speaking window
      setIsSpeaking(true);
      speakUntilTs.current = Date.now() + 500;
      setTimeout(() => setIsSpeaking(false), 550);
    }
  }, [message]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ---------------- Mixer + weights + lipsync ---------------- */
  useFrame((_, dt) => {
    if (mixer) {
      mixer.update(dt);
      scene.updateMatrixWorld(true);
    }
    if (!weightsInited.current || !actions) return;

    const idle = actions[IDLE];
    const talk = actions[TALK];

    // Hysteresis: we're "active" if audio playing OR within sustain window
    const now = Date.now();
    const speakingActive =
      (audio && !audio.paused && !audio.ended) || now < speakUntilTs.current;

    // Targets
    const targetTalk = speakingActive ? 1.0 : 0.0;
    const targetIdle = speakingActive ? BLEND.idleFloor : 1.0;

    // Half-life filtered weight changes (different rise/fall speeds)
    const talkHL = speakingActive ? BLEND.talkRiseHalfLife : BLEND.talkFallHalfLife;
    const idleHL = speakingActive ? BLEND.idleFallHalfLife : BLEND.idleRiseHalfLife;

    const wIdle = idle.getEffectiveWeight();
    const wTalk = talk ? talk.getEffectiveWeight() : 0;

    idle.setEffectiveWeight(expLerp(wIdle, targetIdle, idleHL, dt));
    if (talk) talk.setEffectiveWeight(expLerp(wTalk, targetTalk, talkHL, dt));

    /* -------- Lipsync -------- */
    const frames = lipsyncFrames.current;
    const { head, teeth, dict, inflHead, inflTeeth } = visemeRef.current;
    if (!head || !dict || !inflHead || !frames.length) return;

    // Decay toward neutral
    const decay = speakingActive ? BLEND.decayWhileSpeaking : BLEND.decayWhenSilent;
    const visemeKeys = Object.keys(dict).filter((k) => k.startsWith("viseme_"));
    for (const k of visemeKeys) {
      const i = dict[k];
      if (i === undefined || i >= inflHead.length) continue;
      inflHead[i] = THREE.MathUtils.lerp(inflHead[i], 0, decay);
      if (teeth && inflTeeth && i < inflTeeth.length)
        inflTeeth[i] = THREE.MathUtils.lerp(inflTeeth[i], 0, decay);
    }

    if (!(audio && !audio.paused) && !speakingActive) return;

    const t = audio ? audio.currentTime : 0;
    const cue = frames.find((f) => t >= f.start && t <= f.end);
    if (!cue) return;

    const map = {
      A: "viseme_aa",
      B: "viseme_PP",
      C: "viseme_I",
      D: "viseme_E",
      E: "viseme_O",
      F: "viseme_U",
      G: "viseme_FF",
      H: "viseme_TH",
      X: "viseme_sil",
    };
    const vis = map[cue.value] || "viseme_sil";
    const idx = dict[vis];

    const visemeStrength = {
      viseme_aa: 2.0,
      viseme_E: 1.8,
      viseme_I: 1.6,
      viseme_O: 2.2,
      viseme_U: 2.0,
      viseme_PP: 1.4,
      viseme_FF: 1.3,
      viseme_TH: 1.4,
      viseme_sil: 0.0,
    };
    const target = (visemeStrength[vis] ?? 1.8) * BLEND.globalIntensity;

    if (prevViseme.current !== vis) {
      const pIdx = dict[prevViseme.current];
      if (pIdx !== undefined && pIdx < inflHead.length) {
        inflHead[pIdx] = THREE.MathUtils.lerp(inflHead[pIdx], 0, 0.3);
        if (teeth && inflTeeth && pIdx < inflTeeth.length)
          inflTeeth[pIdx] = THREE.MathUtils.lerp(inflTeeth[pIdx], 0, 0.3);
      }
      prevViseme.current = vis;
    }

    if (idx !== undefined && idx < inflHead.length) {
      inflHead[idx] = Math.min(
        BLEND.visemeClamp,
        THREE.MathUtils.lerp(inflHead[idx], target, BLEND.visemeBlendIn)
      );
      if (teeth && inflTeeth && idx < inflTeeth.length) {
        inflTeeth[idx] = Math.min(
          BLEND.visemeClamp,
          THREE.MathUtils.lerp(inflTeeth[idx], target, BLEND.visemeBlendIn)
        );
      }
      head.morphTargetInfluencesNeedUpdate = true;
      if (teeth) teeth.morphTargetInfluencesNeedUpdate = true;
    }
  });



    // 🧠 Split message into chunks and display sequentially after each audio portion
      /* ---------- Chat bubble: chunked display synced to audio time ---------- */
  const CHUNK_WORDS = 13;         // words per bubble (tweak)
  const FALLBACK_WPS = 0.2;       // words/sec estimate if duration not known

  const [chunks, setChunks] = useState([]);
  const [chunkIndex, setChunkIndex] = useState(0);
  const [currentChunk, setCurrentChunk] = useState("");
  const [bubbleVisible, setBubbleVisible] = useState(false);

  const chunkIndexRef = useRef(0);
  const chunkEndTimesRef = useRef([]);     // cumulative seconds per chunk
  const rafRef = useRef(null);
  const hideTimeoutRef = useRef(null);

  // Split incoming message into word chunks
  useEffect(() => {
    // clear previous timers
    cancelAnimationFrame(rafRef.current);
    clearTimeout(hideTimeoutRef.current);

    if (!message || !message.text) {
      setChunks([]);
      setChunkIndex(0);
      chunkIndexRef.current = 0;
      setCurrentChunk("");
      setBubbleVisible(false);
      chunkEndTimesRef.current = [];
      return;
    }

    const words = message.text.trim().split(/\s+/);
    const newChunks = [];
    for (let i = 0; i < words.length; i += CHUNK_WORDS) {
      newChunks.push(words.slice(i, i + CHUNK_WORDS).join(" "));
    }

    setChunks(newChunks);
    setChunkIndex(0);
    chunkIndexRef.current = 0;
    setCurrentChunk(newChunks[0] || "");
    setBubbleVisible(newChunks.length > 0);
    chunkEndTimesRef.current = []; // will compute when audio info is ready
  }, [message]);

  // Build per-chunk timings + drive the chunk transitions while audio plays
  useEffect(() => {
    if (!audio || !chunks.length) return;

    const buildTimings = () => {
      const ends = [];
      let acc = 0;
      const totalWords =
        (message?.text?.trim().split(/\s+/).length ?? 1) || 1;

      const haveDuration = Number.isFinite(audio.duration) && audio.duration > 0;

      for (const ch of chunks) {
        const w = Math.max(1, ch.trim().split(/\s+/).length);
        const seg = haveDuration ? (audio.duration * w) / totalWords : w / FALLBACK_WPS;
        acc += seg;
        ends.push(acc);
      }
      chunkEndTimesRef.current = ends;
    };

    const tick = () => {
      if (!audio || audio.paused || audio.ended) return;
      const t = audio.currentTime;
      const ends = chunkEndTimesRef.current;
      let idx = chunkIndexRef.current;

      // move forward when we pass current chunk’s end time
      if (idx < ends.length && t >= ends[idx]) {
        const next = Math.min(idx + 1, chunks.length - 1);
        if (next !== idx) {
          chunkIndexRef.current = next;
          setChunkIndex(next);
          setCurrentChunk(chunks[next]);
        }
      }
      rafRef.current = requestAnimationFrame(tick);
    };

    const onPlay = () => {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = requestAnimationFrame(tick);
    };

    const onEnded = () => {
      cancelAnimationFrame(rafRef.current);
      clearTimeout(hideTimeoutRef.current);
      hideTimeoutRef.current = setTimeout(() => {
        setBubbleVisible(false);
      }, 1000); // hide ~1s after finishing
    };

    const onMeta = () => buildTimings();
    buildTimings(); // try immediately
    audio.addEventListener("loadedmetadata", onMeta, { once: true });
    audio.addEventListener("durationchange", onMeta); // some browsers
    audio.addEventListener("play", onPlay);
    audio.addEventListener("ended", onEnded);

    // if audio already playing, start ticking now
    if (!audio.paused && !audio.ended) onPlay();

    return () => {
      cancelAnimationFrame(rafRef.current);
      clearTimeout(hideTimeoutRef.current);
      audio.removeEventListener("loadedmetadata", onMeta);
      audio.removeEventListener("durationchange", onMeta);
      audio.removeEventListener("play", onPlay);
      audio.removeEventListener("ended", onEnded);
    };
  }, [audio, chunks, message]);

  return (
    <group {...props} ref={group} dispose={null}>
      <primitive object={scene} />
      <AnimatePresence>
        {bubbleVisible && currentChunk && (
          <Html position={[0, 2.0, 0]} transform occlude distanceFactor={1.8}>
            <motion.div
              key={chunkIndex} // re-animate on chunk change
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 10 }}
              transition={{ duration: 0.3 }}
              style={{
                background: "rgba(255,255,255,0.9)",
                color: "#0F172A",
                padding: "8px 12px",
                borderRadius: "12px",
                boxShadow: "0 4px 10px rgba(0,0,0,0.15)",
                maxWidth: "220px",
                fontSize: "14px",
                lineHeight: "1.3",
                textAlign: "center",
                fontFamily: "Inter, sans-serif",
                pointerEvents: "none",
                whiteSpace: "pre-wrap",
              }}
            >
              {currentChunk}
            </motion.div>
          </Html>
        )}
      </AnimatePresence>
    </group>
  );

}

useGLTF.preload("/models/UPDryan.glb");
useGLTF.preload("/models/IdleRyan.glb");
useGLTF.preload("/models/Ryantalk.glb");