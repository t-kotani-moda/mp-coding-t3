// Hamburger menu toggle
const hamburger = document.querySelector('.header__hamburger');
const nav = document.querySelector('.header__nav');

hamburger.addEventListener('click', () => {
  hamburger.classList.toggle('is-open');
  nav.classList.toggle('is-open');
});

// Scroll-triggered animation for promotion circles
const promotionGroups = document.querySelectorAll('.promotion__circle-group');
if (promotionGroups.length) {
  const observer = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        const groups = entry.target.closest('.promotion__circles').querySelectorAll('.promotion__circle-group');
        // Stagger: center first, then left and right
        groups.forEach(group => {
          const delay = group.classList.contains('promotion__circle-group--center') ? 0 : 200;
          setTimeout(() => group.classList.add('is-visible'), delay);
        });
        observer.unobserve(entry.target);
      }
    });
  }, { threshold: 0.3 });

  observer.observe(document.querySelector('.promotion__circles'));
}

// Carousel scroll buttons and drag-to-slide
document.querySelectorAll('.works__carousel').forEach(carousel => {
  const track = carousel.querySelector('.works__carousel-track');
  const prevBtn = carousel.querySelector('.works__carousel-btn--prev');
  const nextBtn = carousel.querySelector('.works__carousel-btn--next');

  // Scroll by visible card count, snapping to card boundaries
  const getScrollAmount = () => {
    const card = track.querySelector('.works__card');
    if (!card) return 380;
    const cardWidth = card.offsetWidth;
    const gap = parseFloat(getComputedStyle(track).gap) || 16;
    const step = cardWidth + gap;
    const visibleCount = Math.floor(track.clientWidth / step);
    return step * Math.max(visibleCount, 1);
  };

  prevBtn.addEventListener('click', () => {
    track.scrollBy({ left: -getScrollAmount(), behavior: 'smooth' });
  });

  nextBtn.addEventListener('click', () => {
    track.scrollBy({ left: getScrollAmount(), behavior: 'smooth' });
  });

  // Drag to slide
  let isDragging = false;
  let hasDragged = false;
  let startX = 0;
  let scrollLeft = 0;

  track.addEventListener('mousedown', (e) => {
    isDragging = true;
    hasDragged = false;
    startX = e.pageX - track.offsetLeft;
    scrollLeft = track.scrollLeft;
    track.classList.add('is-dragging');
  });

  track.addEventListener('mousemove', (e) => {
    if (!isDragging) return;
    e.preventDefault();
    const x = e.pageX - track.offsetLeft;
    const walk = x - startX;
    if (Math.abs(walk) > 5) {
      hasDragged = true;
    }
    track.scrollLeft = scrollLeft - walk;
  });

  // Prevent link navigation when dragging (capture phase)
  track.addEventListener('click', (e) => {
    if (hasDragged) {
      e.preventDefault();
      e.stopImmediatePropagation();
    }
  }, true);

  const stopDragging = () => {
    isDragging = false;
    track.classList.remove('is-dragging');
  };

  track.addEventListener('mouseup', stopDragging);
  track.addEventListener('mouseleave', stopDragging);
});
