/** Board text that flips in character by character (CSS `.flap`; still under reduced motion). */
export function SplitFlap({ text, offset = 0 }: { text: string; offset?: number }) {
  return (
    <span aria-label={text} className="whitespace-pre">
      {[...text].map((ch, i) => (
        <span
          key={i}
          aria-hidden
          className="flap"
          style={{ '--i': offset + i } as React.CSSProperties}
        >
          {ch}
        </span>
      ))}
    </span>
  );
}
