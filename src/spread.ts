// Painting too big for one frame: record the brush calls, then replay a slice each frame
export const SLICE = { ms: 8, ops: 400 };

// A stand-in canvas context that only writes down what it was asked to do. Painters may set and call, never read
export function record(paint: (c: any) => void) {
  const ops: any[][] = [];
  paint(new Proxy({}, {
    get: (_, name: string) => (...args: any[]) => { ops.push([name, args]); },
    set: (_, name: string, value) => { ops.push([name, null, value]); return true; }
  }));
  return ops;
}

// Returns a step that paints some more onto c for about SLICE.ms, and answers true once everything is on
export function replay(c: any, ops: any[][], now = () => performance.now()) {
  let next = 0;
  return () => {
    const end = now() + SLICE.ms;
    do {
      for (const stop = Math.min(next + SLICE.ops, ops.length); next < stop; next++) {
        const [name, args, value] = ops[next];
        if (args) c[name](...args); else c[name] = value;
      }
      c.getImageData(0, 0, 1, 1); // make the canvas really paint now, so the clock sees the cost
    } while (next < ops.length && now() < end);
    return next >= ops.length;
  };
}
