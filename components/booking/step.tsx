/** One numbered stage of the booking form. The numbers are the order to complete them in. */
export function Step({
  number,
  title,
  id,
  error,
  children,
}: {
  number: number;
  title: string;
  id?: string;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    // min-w-0: a fieldset otherwise refuses to shrink below its content, and the
    // scrolling date strip would push the whole page sideways on phones.
    <fieldset id={id} data-reveal className="min-w-0 scroll-mt-28 border-t border-espresso pt-6">
      <legend className="float-left mb-8 flex w-full items-baseline gap-4">
        <span className="font-display text-xl text-champagne" aria-hidden="true">
          {String(number).padStart(2, "0")}
        </span>
        <span className="display-md">{title}</span>
      </legend>
      <div className="clear-both">
        {children}
        {error && <p className="mt-4 text-sm text-danger">{error}</p>}
      </div>
    </fieldset>
  );
}
