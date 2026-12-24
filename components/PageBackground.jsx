export default function PageBackground({ desktop, mobile }) {
  return (
    <picture aria-hidden="true" className="portal-background pointer-events-none fixed inset-0 z-0 block overflow-hidden">
      <source media="(max-width: 639px)" srcSet={mobile.src || mobile} />
      <img fetchPriority="high" src={desktop.src || desktop} alt="" className="block h-full w-full object-cover object-center" />
    </picture>
  )
}
