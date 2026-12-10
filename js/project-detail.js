// Build a table-of-contents for project pages by scanning .text-card .card-heading
(function(){
  function slugify(s){
    return s.toString().toLowerCase().trim().replace(/[^a-z0-9]+/g,'-').replace(/(^-|-$)/g,'');
  }

  let tocEntries = [];
  let tocUpdatePending = false;

  function updateActiveTOC(){
    if(!tocEntries.length) return;

    const headerOffset = parseFloat(
      getComputedStyle(document.documentElement).getPropertyValue('--header-offset')
    ) || 56;
    const activationLine = headerOffset + 16;
    let activeEntry = tocEntries[0];

    tocEntries.forEach(entry => {
      if(entry.card.getBoundingClientRect().top <= activationLine){
        activeEntry = entry;
      }
    });

    const atPageBottom = window.scrollY > 0 &&
      window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2;
    if(atPageBottom) activeEntry = tocEntries[tocEntries.length - 1];

    tocEntries.forEach(entry => {
      const isActive = entry === activeEntry;
      entry.link.classList.toggle('active', isActive);
      if(isActive) entry.link.setAttribute('aria-current', 'location');
      else entry.link.removeAttribute('aria-current');
    });
  }

  function scheduleActiveTOCUpdate(){
    if(tocUpdatePending) return;
    tocUpdatePending = true;
    window.requestAnimationFrame(() => {
      tocUpdatePending = false;
      updateActiveTOC();
    });
  }

  function initImageLightbox(){
    const images = document.querySelectorAll('#project-page .in-card-image');
    if(!images.length) return;

    let dialog = document.querySelector('#project-image-lightbox');
    if(!dialog){
      dialog = document.createElement('dialog');
      dialog.id = 'project-image-lightbox';
      dialog.className = 'project-image-lightbox';
      dialog.setAttribute('aria-label', 'Enlarged project image');
      dialog.innerHTML = `
        <button class="image-lightbox-close" type="button" aria-label="Close enlarged image">&times;</button>
        <img src="" alt="">
      `;
      document.body.appendChild(dialog);
    }

    const enlargedImage = dialog.querySelector('img');
    const closeButton = dialog.querySelector('.image-lightbox-close');

    function closeLightbox(){
      if(dialog.open) dialog.close();
      document.body.classList.remove('image-lightbox-open');
    }

    closeButton.addEventListener('click', closeLightbox);
    dialog.addEventListener('close', () => {
      document.body.classList.remove('image-lightbox-open');
    });
    dialog.addEventListener('click', event => {
      if(event.target === dialog) closeLightbox();
    });

    images.forEach(image => {
      if(image.dataset.lightboxInitialized) return;
      image.dataset.lightboxInitialized = 'true';
      image.setAttribute('role', 'button');
      image.setAttribute('tabindex', '0');
      image.setAttribute('aria-label', `Enlarge image: ${image.alt}`);

      function openLightbox(){
        enlargedImage.src = image.currentSrc || image.src;
        enlargedImage.alt = image.alt;
        dialog.showModal();
        document.body.classList.add('image-lightbox-open');
        closeButton.focus();
      }

      image.addEventListener('click', openLightbox);
      image.addEventListener('keydown', event => {
        if(event.key === 'Enter' || event.key === ' '){
          event.preventDefault();
          openLightbox();
        }
      });
    });
  }

  function initVideoLightbox(){
    const buttons = document.querySelectorAll('#project-page #quick-info .demo-button[data-video]');
    if(!buttons.length) return;

    const dialog = document.createElement('dialog');
    dialog.id = 'project-video-lightbox';
    dialog.className = 'project-image-lightbox';
    dialog.setAttribute('aria-label', 'Project video demo');
    dialog.innerHTML = `
      <button class="image-lightbox-close" type="button" aria-label="Close video demo">&times;</button>
      <div class="project-video-options" role="group" aria-label="Choose a demo video" hidden></div>
      <iframe title="Project video demo" allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen></iframe>
    `;
    document.body.appendChild(dialog);

    const iframe = dialog.querySelector('iframe');
    const options = dialog.querySelector('.project-video-options');
    const closeButton = dialog.querySelector('.image-lightbox-close');

    function closeLightbox(){
      if(dialog.open) dialog.close();
      iframe.src = '';
      document.body.classList.remove('image-lightbox-open');
    }

    closeButton.addEventListener('click', closeLightbox);
    dialog.addEventListener('close', () => {
      iframe.src = '';
      document.body.classList.remove('image-lightbox-open');
    });
    dialog.addEventListener('click', event => {
      if(event.target === dialog) closeLightbox();
    });

    function parseVideos(button){
      const data = button.dataset.video.trim();
      if(!data){
        console.error('Demo button has no video URL.', button);
        return null;
      }
      if(!data.startsWith('[')){
        return [{label: button.textContent.trim() || 'Demo', url: data}];
      }

      let videos;
      try {
        videos = JSON.parse(data);
      } catch(error) {
        console.error('Unable to parse demo video list.', error);
        return null;
      }

      if(!Array.isArray(videos) || !videos.length ||
        videos.some(video => !video || typeof video.label !== 'string' ||
          !video.label.trim() || typeof video.url !== 'string' || !video.url.trim())){
        console.error('Demo video lists must contain labeled video URLs.', button);
        return null;
      }
      return videos;
    }

    function selectVideo(video, selectedIndex){
      iframe.src = video.url;
      iframe.title = video.label;
      options.querySelectorAll('button').forEach((option, index) => {
        option.setAttribute('aria-pressed', String(index === selectedIndex));
      });
    }

    buttons.forEach(button => {
      button.addEventListener('click', () => {
        const videos = parseVideos(button);
        if(!videos) return;

        options.replaceChildren();
        options.hidden = videos.length < 2;
        dialog.classList.toggle('has-video-options', videos.length > 1);
        videos.forEach((video, index) => {
          const option = document.createElement('button');
          option.type = 'button';
          option.className = 'project-video-option';
          option.textContent = video.label;
          option.setAttribute('aria-pressed', 'false');
          option.addEventListener('click', () => selectVideo(video, index));
          options.appendChild(option);
        });

        selectVideo(videos[0], 0);
        dialog.showModal();
        document.body.classList.add('image-lightbox-open');
        closeButton.focus();
      });
    });
  }

  function buildTOC(){
    const toc = document.querySelector('#project-toc ul');
    if(!toc) return;
    toc.innerHTML = '';
    tocEntries = [];
    // find headings inside .text-card elements, but skip the TOC card itself
    const cards = document.querySelectorAll('#project-page .text-card');
    cards.forEach(card => {
      if(card.closest && card.closest('#project-toc')) return; // skip TOC card
      const h = card.querySelector('.card-heading');
      if(!h) return;
      const title = h.textContent.trim();
      const baseId = card.id || slugify(title);
      let id = baseId;
      let suffix = 1;
      let existing = document.getElementById(id);
      while(existing && existing !== card){
        id = baseId + '-' + suffix;
        suffix++;
        existing = document.getElementById(id);
      }
      card.id = id;
      const li = document.createElement('li');
      const a = document.createElement('a');
      a.href = '#' + id;
      a.textContent = title;
      a.addEventListener('click', (e)=>{
        e.preventDefault();
        document.getElementById(id).scrollIntoView({behavior:'smooth', block:'start'});
        a.blur();
      });
      li.appendChild(a);
      toc.appendChild(li);
      tocEntries.push({card, link: a});
    });
    updateActiveTOC();
  }

  // build after includes load and DOM ready
  function init(){
    buildTOC();
    initImageLightbox();
    initVideoLightbox();
    window.addEventListener('scroll', scheduleActiveTOCUpdate, {passive: true});
    window.addEventListener('resize', scheduleActiveTOCUpdate);
  }

  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded', init);
  else init();
  window.addEventListener('includes:loaded', ()=> setTimeout(buildTOC,10));
})();
