// Progressive enhancement: content remains visible without JavaScript or motion.
if ('IntersectionObserver' in window && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      entry.target.classList.add('companies-visible');
      observer.unobserve(entry.target);
    }
  }, { threshold: .08 });
  document.querySelectorAll('[data-companies-reveal]').forEach(element => {
    element.classList.add('companies-reveal-ready');
    observer.observe(element);
  });
}
