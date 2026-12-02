import { useState, useEffect } from 'react';

export function MediumPrimitiveHooks({ seed }: { seed: number }) {
  const [a, setA] = useState(seed);
  const [b, setB] = useState(0);
  const [c, setC] = useState(0);
  const [d, setD] = useState(0);
  const [e, setE] = useState(0);
  const [f, setF] = useState(0);

  useEffect(() => {
    setB(a + seed);
    setC(a + 1);
  }, [a, seed]);

  useEffect(() => {
    setD(d + seed);
    setE(e + 1);
    setF(f + 1);
  }, [seed]);

  return <div>{a + b + c + d + e + f}</div>;
}
