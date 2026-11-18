import { stagger } from "@/lib/motion";

/** The opening block of an inner page: one large title and an optional lede. */
export function PageIntro({
  title,
  children,
}: {
  title: string;
  children?: React.ReactNode;
}) {
  return (
    <header className="container-x pt-16 pb-14 md:pt-24 md:pb-20">
      <h1 className="display-xl enter-headline max-w-[14ch]" style={stagger(0)}>{title}</h1>
      {children && (
        <p className="lede enter mt-8 max-w-[52ch]" style={stagger(2)}>
          {children}
        </p>
      )}
    </header>
  );
}
