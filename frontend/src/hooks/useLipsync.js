import { useEffect, useRef } from "react";

export const useLipsync = (audio, headMeshRef) => {
  const analyserRef = useRef(null);
  const dataArrayRef = useRef(null);
  const animationFrameRef = useRef(null);

  useEffect(() => {
    // Cleanup from previous audio
    if (animationFrameRef.current) cancelAnimationFrame(animationFrameRef.current);

    if (!audio || !headMeshRef.current) {
      console.warn("⏳ Lipsync: waiting for audio or head mesh...");
      return;
    }

    const head = headMeshRef.current;
    if (
      !head.morphTargetDictionary ||
      !head.morphTargetInfluences ||
      Object.keys(head.morphTargetDictionary).length === 0
    ) {
      console.warn("⚠️ Lipsync: Head mesh has no morph targets, skipping.");
      return;
    }

    // 🎧 Create analyser for real-time amplitude analysis
    const context = new (window.AudioContext || window.webkitAudioContext)();
    const source = context.createMediaElementSource(audio);
    const analyser = context.createAnalyser();
    analyser.fftSize = 512;

    const bufferLength = analyser.frequencyBinCount;
    const dataArray = new Uint8Array(bufferLength);

    source.connect(analyser);
    analyser.connect(context.destination);

    analyserRef.current = analyser;
    dataArrayRef.current = dataArray;

    // Detect the most likely mouth morph target name
    const morphKeys = Object.keys(head.morphTargetDictionary);
    const mouthKey =
      morphKeys.find((k) =>
        ["mouthOpen", "viseme_aa", "jawOpen", "viseme_o", "viseme_FF"].includes(k)
      ) || morphKeys[0];

    const mouthIndex = head.morphTargetDictionary[mouthKey];
    console.log("👄 Lipsync using morph target:", mouthKey, "→ index", mouthIndex);

    // 🔁 Animation loop
    const animate = () => {
      if (!analyserRef.current || !dataArrayRef.current || !head) return;
      analyserRef.current.getByteFrequencyData(dataArrayRef.current);

      // Compute average amplitude
      const avg =
        dataArrayRef.current.reduce((a, b) => a + b, 0) /
        dataArrayRef.current.length;

      // Normalize 0–255 → 0–1 range
      const mouthValue = Math.min(1, avg / 150);

      if (Array.isArray(head.morphTargetInfluences) && mouthIndex !== undefined) {
        head.morphTargetInfluences[mouthIndex] = mouthValue;
      }

      animationFrameRef.current = requestAnimationFrame(animate);
    };

    animate();

    // 🧹 Cleanup on unmount
    return () => {
      cancelAnimationFrame(animationFrameRef.current);
      try {
        context.close();
      } catch {}
    };
  }, [audio, headMeshRef]);
};
