/** A name whose letters hop when you run the cursor over them. */
export function Letters({ children: text }: { children: string }) {
  const words = text.split(/(\s+)/);
  return (
    <>
      <span className="sr-only">{text}</span>
      <span aria-hidden="true">
        {words.map((word, i) =>
          word.trim() ? (
            // biome-ignore lint/suspicious/noArrayIndexKey: letters never reorder
            <span key={i} className="inline-block">
              {[...word].map((letter, j) => (
                <span
                  // biome-ignore lint/suspicious/noArrayIndexKey: letters never reorder
                  key={j}
                  data-letter
                  className="inline-block origin-bottom"
                >
                  {letter}
                </span>
              ))}
            </span>
          ) : (
            " "
          ),
        )}
      </span>
    </>
  );
}
