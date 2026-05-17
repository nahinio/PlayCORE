const { invoke, open, send } = window.electronAPI;

// Window Controls
document.addEventListener('DOMContentLoaded', () => {
  const minBtn = document.getElementById('min-button');
  const maxBtn = document.getElementById('max-button');
  const closeBtn = document.getElementById('close-button');
  
  if (minBtn) minBtn.onclick = () => send('window-minimize');
  if (maxBtn) maxBtn.onclick = () => send('window-maximize');
  if (closeBtn) closeBtn.onclick = () => send('window-close');
});

async function loadCourses() {
  try {
    const coursesObj = await invoke('get_courses');
    const courseEntries = Object.entries(coursesObj || {});
    
    const countEl = document.getElementById('course-count');
    if (countEl) {
      countEl.innerText = `${courseEntries.length} course${courseEntries.length !== 1 ? 's' : ''} in your library`;
    }
    
    const grid = document.getElementById('course-grid');
    const emptyState = document.getElementById('empty-state');
    
    if (courseEntries.length === 0) {
      grid.style.display = 'none';
      emptyState.style.display = 'flex';
      return;
    }
    
    grid.style.display = 'grid';
    emptyState.style.display = 'none';
    grid.innerHTML = '';
    
    for (const [id, c] of courseEntries) {
      const pct = c.stats ? c.stats.completion_percentage : 0;
      const total = c.stats ? c.stats.total_lessons : 0;
      const completed = c.stats ? c.stats.completed_lessons : 0;
      
      const card = document.createElement('div');
      card.className = 'card';
      card.onclick = () => window.openCourse(id);
      
      const thumbUrl = c.thumbnail ? `file:///${c.thumbnail.replace(/\\/g, '/')}` : '';
      const thumbHtml = thumbUrl 
        ? `<img src="${thumbUrl}" style="width:100%;height:100%;object-fit:cover;">`
        : `<div style="width:100%;height:100%;background:var(--s2);display:flex;align-items:center;justify-content:center;color:var(--t4)">No Image</div>`;

      card.innerHTML = `
        <div class="card-img-wrap">
          ${thumbHtml}
          <div class="card-prog-bg"><div class="card-prog-fill" style="width: ${pct}%"></div></div>
          <div class="card-play-overlay">
            <svg viewBox="0 0 24 24" fill="currentColor" width="48" height="48"><polygon points="5 3 19 12 5 21 5 3"></polygon></svg>
          </div>
          <button class="btn-del" onclick="event.stopPropagation(); confirmDelete('${id}','${c.name.replace(/'/g, "\\'")}')" title="Remove Course">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="16" height="16"><path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><line x1="10" y1="11" x2="10" y2="17"/><line x1="14" y1="11" x2="14" y2="17"/></svg>
          </button>
        </div>
        <div class="card-body">
          <h3 class="card-name" title="${c.name}">${c.name}</h3>
          <div class="card-meta">
            <span>${completed} / ${total} lessons</span>
            <span style="opacity:0.4">•</span>
            <span>${Math.round(pct)}%</span>
          </div>
          ${c.last_accessed ? `<div class="last-badge"><span class="dot"></span>Recently accessed</div>` : ''}
        </div>
      `;
      grid.appendChild(card);
    }
  } catch (err) {
    console.error("Failed to load courses:", err);
  }
}

let newCourseFolder = null;
let newCourseThumb = null;

window.openModal = function() {
  newCourseFolder = null;
  newCourseThumb = null;
  document.getElementById('folder-btn').innerHTML = '<span style="opacity: 0.5">Click to select folder...</span>';
  document.getElementById('thumb-btn').innerHTML = '<span style="opacity: 0.5">Click to select image...</span>';
  document.getElementById('add-btn').disabled = true;
  document.getElementById('modal-status').innerHTML = '';
  document.getElementById('add-overlay').style.display = 'flex';
};

window.closeModal = function(e) {
  if (e && e.target !== document.getElementById('add-overlay')) return;
  document.getElementById('add-overlay').style.display = 'none';
};

window.selectCourseFolder = async function() {
  try {
    const selected = await open({ directory: true, multiple: false });
    if (selected) {
      newCourseFolder = selected;
      document.getElementById('folder-btn').innerText = selected;
      document.getElementById('add-btn').disabled = false;
    }
  } catch (err) { console.error(err); }
};

window.selectCourseThumb = async function() {
  try {
    const selected = await open({
      directory: false,
      multiple: false,
      filters: [{ name: 'Images', extensions: ['jpg', 'png', 'jpeg', 'webp'] }]
    });
    if (selected) {
      newCourseThumb = selected;
      document.getElementById('thumb-btn').innerText = selected;
    }
  } catch (err) { console.error(err); }
};

window.submitCourse = async function() {
  if (!newCourseFolder) return;
  try {
    document.getElementById('modal-status').innerHTML = 'Adding course...';
    document.getElementById('add-btn').disabled = true;
    await invoke('add_course', { path: newCourseFolder, thumbPath: newCourseThumb });
    document.getElementById('add-overlay').style.display = 'none';
    loadCourses();
  } catch (err) {
    document.getElementById('modal-status').innerHTML = `<span style="color:red">Error: ${err}</span>`;
    document.getElementById('add-btn').disabled = false;
  }
};

let currentCourseId = null;
let currentProgress = {};
let currentLessonPath = null;
let currentVideo = null;
window.flatLessons = [];

window.toggleSidebar = function() {
  const sidebar = document.getElementById('sidebar');
  if (sidebar) sidebar.classList.toggle('collapsed');
};

window.closeLesson = function() {
  showDashboard();
};

let deleteTargetId = null;

window.confirmDelete = function(id, name) {
  deleteTargetId = id;
  document.getElementById('del-text').innerText = `Are you sure you want to remove "${name}" from your library? Your progress will be preserved.`;
  document.getElementById('del-overlay').classList.add('open');
};

window.cancelDelete = function(e) {
  if (e && e.target !== document.getElementById('del-overlay')) return;
  document.getElementById('del-overlay').classList.remove('open');
  deleteTargetId = null;
};

window.doDelete = async function() {
  if (!deleteTargetId) return;
  try {
    await invoke('delete_course', deleteTargetId);
    document.getElementById('del-overlay').classList.remove('open');
    deleteTargetId = null;
    loadCourses();
  } catch (err) {
    console.error("Failed to delete course:", err);
  }
};

window.clearLibrary = function() {
  document.getElementById('clear-overlay').classList.add('open');
};

window.cancelClear = function(e) {
  if (e && e.target !== document.getElementById('clear-overlay')) return;
  document.getElementById('clear-overlay').classList.remove('open');
};

window.doClear = async function() {
  try {
    await invoke('clear_library');
    document.getElementById('clear-overlay').classList.remove('open');
    loadCourses();
  } catch (err) {
    console.error("Failed to clear library:", err);
  }
};

window.showDashboard = function() {
  document.getElementById('lesson-view').style.display = 'none';
  document.getElementById('dashboard-view').style.display = 'block';
  document.getElementById('lv-nav-btns').style.display = 'none';
  if (currentVideo) {
    currentVideo.pause();
    currentVideo.removeAttribute('src');
    currentVideo.load();
    currentVideo = null;
  }
  document.getElementById('lv-content').innerHTML = '';
  loadCourses();
};

window.closeLesson = window.showDashboard;

window.toggleSidebar = function() {
  const sb = document.getElementById('sidebar');
  if (sb.style.marginRight === '-360px') {
    sb.style.marginRight = '0';
  } else {
    sb.style.marginRight = '-360px';
  }
};

window.openCourse = async function(id) {
  document.getElementById('dashboard-view').style.display = 'none';
  document.getElementById('lesson-view').style.display = 'block';
  document.getElementById('lv-nav-btns').style.display = 'flex';
  document.getElementById('lv-content').innerHTML = '<div style="color:var(--t4);padding:40px;text-align:center;">Loading course...</div>';
  document.getElementById('sb-body').innerHTML = '';
  document.getElementById('lv-lesson-title').innerText = '';
  document.getElementById('lv-lesson-path').innerText = '';
  document.getElementById('lv-lesson-type').innerText = '';
  
  try {
    const data = await invoke('get_course_content', id);
    if (!data) return;
    currentCourseId = id;
    currentProgress = data.progress || {};
    const nameEl = document.getElementById('lv-course-name');
    if (nameEl) nameEl.innerText = data.course.name;
    
    window.flatLessons = [];
    const treeHtml = buildSidebar(data.tree);
    document.getElementById('sb-body').innerHTML = treeHtml;
    
    const last = data.course.last_lesson;
    if (last) {
      const found = window.flatLessons.find(l => l.path === last);
      if (found) loadLesson(found);
      else if (window.flatLessons.length > 0) loadLesson(window.flatLessons[0]);
    } else if (window.flatLessons.length > 0) {
      loadLesson(window.flatLessons[0]);
    }
  } catch (err) { console.error(err); }
};

function cleanName(name) {
  // Remove 01 -, 001 -, 01. , etc.
  return name.replace(/^\d+[\s.-]+/, '').trim();
}

function buildSidebar(nodes) {
  const { html } = getFolderStats(nodes);
  return html;
}

function getFolderStats(nodes) {
  let html = '';
  let allDone = true;
  let hasActive = false;
  
  for (const n of nodes) {
    if (n.type === 'folder') {
      const stats = getFolderStats(n.children);
      if (!stats.allDone) allDone = false;
      if (stats.hasActive) hasActive = true;
      html += `
        <div class="s-mod ${stats.allDone ? 'all-done' : ''} ${stats.hasActive ? 'active-mod' : ''}">
          <div class="s-mod-hd" onclick="toggleFolder(this)">
            <span class="s-mod-t">${cleanName(n.name)}</span>
            <span class="s-mod-arr ${stats.hasActive ? 'open' : ''}"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="6 9 12 15 18 9"></polyline></svg></span>
          </div>
          <div class="s-mod-bd ${stats.hasActive ? 'open' : ''}">
            ${stats.html}
          </div>
        </div>
      `;
    } else {
      window.flatLessons.push(n);
      const isDone = currentProgress[n.path]?.completed;
      if (!isDone) allDone = false;
      const isActive = currentLessonPath === n.path;
      if (isActive) hasActive = true;
      
      const idx = window.flatLessons.length - 1;
      const icon = n.lesson_type === 'video' 
        ? `<svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor"><polygon points="5 3 19 12 5 21 5 3"></polygon></svg>`
        : `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline></svg>`;

      html += `
        <a href="#" class="s-lr ${isDone ? 'done' : ''} ${isActive ? 'active' : ''}" id="sb-item-${n.path.replace(/[^a-z0-9]/gi, '-')}" onclick="loadLesson(window.flatLessons[${idx}])">
          <div class="s-lr-i">${icon}</div>
          <div class="s-lr-txt">
            <span class="s-lr-n">${cleanName(n.name)}</span>
            <span class="s-lr-m">${n.lesson_type}</span>
          </div>
          <div class="s-lr-chk ${isDone ? 'done' : ''}">${isDone ? '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="3"><polyline points="20 6 9 17 4 12"></polyline></svg>' : ''}</div>
        </a>
      `;
    }
  }
  return { html, allDone, hasActive };
}

window.toggleFolder = function(el) {
  el.nextElementSibling.classList.toggle('open');
  el.querySelector('.s-mod-arr').classList.toggle('open');
};

window.loadLesson = async function(node) {
  console.log("Loading lesson:", node.path);
  currentLessonPath = node.path;
  
  document.getElementById('dashboard-view').style.display = 'none';
  document.getElementById('lesson-view').style.display = 'block';
  document.getElementById('lv-nav-btns').style.display = 'flex';
  
  if (currentCourseId) {
    invoke('update_last_lesson', { courseId: currentCourseId, lessonPath: node.path });
  }

  document.querySelectorAll('.s-lr').forEach(el => el.classList.remove('active'));
  document.querySelectorAll('.s-mod').forEach(el => el.classList.remove('active-mod'));
  
  const activeItem = document.getElementById(`sb-item-${node.path.replace(/[^a-z0-9]/gi, '-')}`);
  if (activeItem) {
    activeItem.classList.add('active');
    
    // Expand and highlight parent folders
    let parent = activeItem.parentElement;
    while (parent) {
      if (parent.classList && parent.classList.contains('s-mod')) {
        parent.classList.add('active-mod');
        const bd = parent.querySelector('.s-mod-bd');
        const arr = parent.querySelector('.s-mod-arr');
        if (bd && !bd.classList.contains('open')) {
          bd.classList.add('open');
          if (arr) arr.classList.add('open');
        }
      }
      parent = parent.parentElement;
      if (parent && parent.id === 'sb-body') break;
    }
    
    // Scroll active item into view smoothly
    const sbBody = document.getElementById('sb-body');
    if (sbBody) {
      const sbRect = sbBody.getBoundingClientRect();
      const itemRect = activeItem.getBoundingClientRect();
      const relativeTop = itemRect.top - sbRect.top + sbBody.scrollTop;
      sbBody.scrollTo({ top: relativeTop - sbBody.clientHeight / 2 + itemRect.height / 2, behavior: 'smooth' });
    }
  }

  const isDone = currentProgress[node.path]?.completed;
  const btn = document.getElementById('complete-btn');
  if (btn) {
    btn.innerText = isDone ? 'Completed' : 'Mark as Completed';
    btn.className = isDone ? 'btn btn-success' : 'btn btn-ghost';
  }
  
  document.getElementById('lv-lesson-title').innerText = node.name;
  document.getElementById('lv-lesson-path').innerText = node.path.split('/').join(' / ');
  document.getElementById('lv-lesson-type').innerText = node.lesson_type.toUpperCase();
  
  const content = document.getElementById('lv-content');
  const fileUrl = 'file:///' + node.fullPath.replace(/\\/g, '/').replace(/#/g, '%23').replace(/\?/g, '%3F');
  
  const idx = window.flatLessons.findIndex(n => n.path === node.path);
  const prev = idx > 0 ? window.flatLessons[idx - 1] : null;
  const next = idx >= 0 && idx < window.flatLessons.length - 1 ? window.flatLessons[idx + 1] : null;
  
  if (node.lesson_type === 'video') {
    content.innerHTML = `
      <div class="player-wrap" id="player-wrap" style="transform: translateZ(0); backface-visibility: hidden;">
        <video id="vid" preload="metadata" src="${fileUrl}"></video>
        
        <div id="up-next-overlay" style="display:none; position:absolute; inset:0; background:rgba(0,0,0,0.85); z-index:50; flex-direction:column; align-items:center; justify-content:center; color:#fff;">
          <div style="font-size:.85rem; font-weight:700; text-transform:uppercase; letter-spacing:1px; color:var(--t4); margin-bottom:8px">Up Next</div>
          <div style="font-size:1.4rem; font-weight:700; margin-bottom:24px; text-align:center; max-width:80%; line-height:1.3">${next ? next.name : ''}</div>
          <div style="display:flex; gap:12px; align-items:center">
            <button class="btn btn-ghost" onclick="window.cancelNext()">Cancel</button>
            <button class="btn btn-primary" onclick="window.playNext()">Play Now (<span id="next-counter">10</span>)</button>
          </div>
        </div>

        <div class="controls" id="controls">
          <div class="prog-row">
            <div class="prog-bar" id="prog-bar">
              <div class="prog-fill" id="prog-fill"></div>
              <div class="prog-thumb" id="prog-thumb"></div>
            </div>
            <span class="time" id="time-disp">0:00 / 0:00</span>
          </div>
          <div class="btm">
            <button class="c-btn" id="play-btn" title="Play/Pause (Space)">
              <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><polygon points="5 3 19 12 5 21 5 3"></polygon></svg>
            </button>
            ${next ? `<button class="c-btn" id="player-next-btn" title="Next Lesson" onclick="window.playNext()">
              <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><polygon points="5 4 15 12 5 20 5 4"></polygon><line x1="19" y1="5" x2="19" y2="19" stroke="currentColor" stroke-width="2"></line></svg>
            </button>` : ''}
            <div class="vol-wrap">
              <button class="c-btn" id="mute-btn"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon><path d="M19.07 4.93a10 10 0 0 1 0 14.14M15.54 8.46a5 5 0 0 1 0 7.07"></path></svg></button>
              <input type="range" class="vol-slider" id="vol-slider" min="0" max="1" step="0.05" value="1">
            </div>
            <span class="spacer"></span>
            <button class="speed-btn" id="speed-btn" onclick="document.getElementById('speed-menu').classList.toggle('open')">1×</button>
            <div class="speed-menu" id="speed-menu">
              <button class="speed-opt" onclick="window.setSpeed(0.5)">0.5×</button>
              <button class="speed-opt" onclick="window.setSpeed(0.75)">0.75×</button>
              <button class="speed-opt active" onclick="window.setSpeed(1)">1×</button>
              <button class="speed-opt" onclick="window.setSpeed(1.25)">1.25×</button>
              <button class="speed-opt" onclick="window.setSpeed(1.5)">1.5×</button>
              <button class="speed-opt" onclick="window.setSpeed(2)">2×</button>
            </div>
            <button class="c-btn" id="theater-btn"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2"><path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3"></path></svg></button>
            <button class="sub-btn" id="sub-btn">CC</button>
          </div>
        </div>
        <button class="theater-close" id="theater-close">Exit Theater</button>
      </div>
    `;

    setupPlayer(content, node, next);
  } else {
    const ext = node.fullPath.split('.').pop().toLowerCase();
    if (ext === 'pdf') {
      content.innerHTML = `<div class="file-viewer-wrap"><embed src="${fileUrl}" type="application/pdf" width="100%" height="800px" style="border-radius:8px; border:1px solid var(--b1);"></div>`;
    } else if (ext === 'html') {
      content.innerHTML = `<div class="file-viewer-wrap"><iframe src="${fileUrl}" width="100%" height="800px" style="border:1px solid var(--b1); border-radius:8px; background: white;"></iframe></div>`;
    } else if (ext === 'txt' || ext === 'md') {
      const text = await invoke('read_file', node.fullPath);
      content.innerHTML = `<div class="text-viewer" style="background:var(--s1); border:1px solid var(--b1); border-radius:8px; padding:30px; line-height:1.6; color:var(--t2); max-height:800px; overflow-y:auto; white-space: pre-wrap;">${text || ''}</div>`;
    } else {
      content.innerHTML = `<div style="padding:40px; text-align:center;"><a href="${fileUrl}" target="_blank" style="color:var(--gold)">Open ${node.name}</a></div>`;
    }
  }

  // Navigation Buttons
  const navRow = document.createElement('div');
  navRow.className = 'nav-row';
  navRow.style = 'display:flex; gap:12px; margin-top:28px; padding-top:20px; border-top:1px solid var(--b1);';
  
  const prevBtn = document.createElement('button');
  prevBtn.className = 'btn btn-ghost';
  prevBtn.innerHTML = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" style="margin-right:4px"><line x1="19" y1="12" x2="5" y2="12"></line><polyline points="12 19 5 12 12 5"></polyline></svg> Previous';
  prevBtn.disabled = !prev;
  if (prev) prevBtn.onclick = () => loadLesson(prev);
  
  const nextBtn = document.createElement('button');
  nextBtn.className = 'btn btn-primary';
  nextBtn.innerHTML = 'Next <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" style="margin-left:4px"><line x1="5" y1="12" x2="19" y2="12"></line><polyline points="12 5 19 12 12 19"></polyline></svg>';
  nextBtn.disabled = !next;
  if (next) nextBtn.onclick = () => { markCompleted(); setTimeout(() => loadLesson(next), 100); };
  
  navRow.appendChild(prevBtn);
  navRow.appendChild(nextBtn);
  content.appendChild(navRow);
};

function srtToVtt(srt) {
  // More robust SRT to VTT conversion
  let vtt = 'WEBVTT\n\n' + srt
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g, '$1.$2'); // Convert all time separators
  return vtt;
}

async function tryLoadSubtitle(video, node, subBtn) {
  try {
    const subPath = await invoke('find_subtitle', node.fullPath);
    if (!subPath) return null;
    
    const subContent = await invoke('read_file', subPath);
    if (subContent && subContent.trim().length > 0) {
      console.log("Loading subtitle:", subPath);
      const isSrt = subPath.toLowerCase().endsWith('.srt');
      const vtt = isSrt ? srtToVtt(subContent) : subContent;
      
      const blob = new Blob([vtt], { type: 'text/vtt' });
      const url = URL.createObjectURL(blob);
      
      const track = document.createElement('track');
      track.kind = 'subtitles';
      track.srclang = 'en';
      track.label = 'English'; // Simplified label
      track.src = url;
      track.default = true;
      
      video.appendChild(track);
      
      // Force activation
      setTimeout(() => {
        if (track.track) {
          track.track.mode = 'showing';
          subBtn.classList.add('on');
        }
      }, 100);
      
      return track;
    }
  } catch (e) {
    console.error("Subtitle load error:", e);
  }
  return null;
}

function setupPlayer(content, node, next) {
  currentVideo = content.querySelector('video');
  const wrap = document.getElementById('player-wrap');
  const playBtn = document.getElementById('play-btn');
  const progFill = document.getElementById('prog-fill');
  const progThumb = document.getElementById('prog-thumb');
  const timeDisp = document.getElementById('time-disp');
  const pb = document.getElementById('prog-bar');
  const volSlider = document.getElementById('vol-slider');
  const theaterBtn = document.getElementById('theater-btn');
  const theaterClose = document.getElementById('theater-close');
  const subBtn = document.getElementById('sub-btn');

  function fmt(s){s=s||0; return `${Math.floor(s/60)}:${String(Math.floor(s%60)).padStart(2,'0')}`;}
  
  let trackEl = null;
  subBtn.style.display = 'none'; // Hide by default
  
  tryLoadSubtitle(currentVideo, node, subBtn).then(t => {
    if (t) {
      trackEl = t;
      subBtn.style.display = 'block'; // Show if subtitle is found
    }
  });

  subBtn.onclick = () => {
    if (!trackEl) return;
    const mode = trackEl.track.mode === 'showing' ? 'hidden' : 'showing';
    trackEl.track.mode = mode;
    subBtn.classList.toggle('on', mode === 'showing');
  };

  let lastSave = 0;
  let rafId = null;

  currentVideo.addEventListener('timeupdate', () => {
    if (!currentVideo.duration) return;
    
    if (rafId) cancelAnimationFrame(rafId);
    rafId = requestAnimationFrame(() => {
      const pct = currentVideo.currentTime / currentVideo.duration * 100;
      progFill.style.width = pct + '%';
      progThumb.style.left = pct + '%';
      timeDisp.textContent = fmt(currentVideo.currentTime) + ' / ' + fmt(currentVideo.duration);
    });
    
    const sec = Math.floor(currentVideo.currentTime);
    if (sec % 15 === 0 && sec !== lastSave) {
      lastSave = sec;
      invoke('save_progress', { courseId: currentCourseId, lessonPath: node.path, progress_seconds: currentVideo.currentTime });
    }
  });

  currentVideo.addEventListener('loadedmetadata', () => {
    const saved = currentProgress[node.path]?.progress_seconds || 0;
    if (saved > 0) currentVideo.currentTime = saved;
    if (window._globalSpeed) currentVideo.playbackRate = window._globalSpeed;
    if (window._globalVol !== undefined) {
      currentVideo.volume = window._globalVol;
      volSlider.value = window._globalVol;
    }
    currentVideo.play().catch(() => wrap.classList.add('paused'));
  });

  currentVideo.addEventListener('playing', () => {
    wrap.classList.remove('paused');
    playBtn.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><rect x="6" y="4" width="4" height="16"></rect><rect x="14" y="4" width="4" height="16"></rect></svg>';
  });

  currentVideo.addEventListener('pause', () => {
    wrap.classList.add('paused');
    playBtn.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><polygon points="5 3 19 12 5 21 5 3"></polygon></svg>';
  });

  currentVideo.addEventListener('ended', () => {
    markCompleted();
    if (next) showUpNext();
  });

  playBtn.onclick = () => {
    if (currentVideo.paused) currentVideo.play();
    else currentVideo.pause();
  };

  pb.onclick = (e) => {
    const rect = pb.getBoundingClientRect();
    const pct = (e.clientX - rect.left) / rect.width;
    currentVideo.currentTime = pct * currentVideo.duration;
  };

  const toggleTheater = (e) => {
    if (e) e.stopPropagation();
    wrap.classList.toggle('theater');
  };

  theaterBtn.addEventListener('click', toggleTheater);
  theaterClose.addEventListener('click', toggleTheater);
  currentVideo.addEventListener('dblclick', toggleTheater);
  
  volSlider.oninput = () => { currentVideo.volume = volSlider.value; window._globalVol = volSlider.value; };

  window.setSpeed = (s) => {
    currentVideo.playbackRate = s;
    window._globalSpeed = s;
    document.getElementById('speed-btn').innerText = s + '×';
    document.querySelectorAll('.speed-opt').forEach(b => b.classList.toggle('active', parseFloat(b.innerText) === s));
    document.getElementById('speed-menu').classList.remove('open');
  };

  if (window._globalSpeed) window.setSpeed(window._globalSpeed);
}

function showUpNext() {
  const overlay = document.getElementById('up-next-overlay');
  if (!overlay) return;
  overlay.style.display = 'flex';
  let count = 10;
  const counter = document.getElementById('next-counter');
  window.nextTimer = setInterval(() => {
    count--;
    counter.innerText = count;
    if (count <= 0) window.playNext();
  }, 1000);
}

window.cancelNext = () => {
  if (window.nextTimer) clearInterval(window.nextTimer);
  document.getElementById('up-next-overlay').style.display = 'none';
};

window.playNext = () => {
  window.cancelNext();
  const idx = window.flatLessons.findIndex(n => n.path === currentLessonPath);
  if (idx >= 0 && idx < window.flatLessons.length - 1) loadLesson(window.flatLessons[idx + 1]);
};

window.markCompleted = async function() {
  if (!currentLessonPath) return;
  const isDone = currentProgress[currentLessonPath]?.completed;
  const newStatus = !isDone;
  
  await invoke('save_progress', { courseId: currentCourseId, lessonPath: currentLessonPath, completed: newStatus });
  
  if (!currentProgress[currentLessonPath]) currentProgress[currentLessonPath] = {};
  currentProgress[currentLessonPath].completed = newStatus;
  
  const item = document.getElementById(`sb-item-${currentLessonPath.replace(/[^a-z0-9]/gi, '-')}`);
  if (item) { 
    const chk = item.querySelector('.s-lr-chk');
    if (newStatus) {
      item.classList.add('done'); 
      if (chk) { 
        chk.classList.add('done'); 
        chk.innerHTML = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="3"><polyline points="20 6 9 17 4 12"></polyline></svg>'; 
      }
    } else {
      item.classList.remove('done');
      if (chk) {
        chk.classList.remove('done');
        chk.innerHTML = '';
      }
    }
  }
  
  const btn = document.getElementById('complete-btn');
  if (btn) {
    btn.innerText = newStatus ? 'Completed' : 'Mark as Completed';
    btn.className = newStatus ? 'btn btn-success' : 'btn btn-ghost';
  }
};

window.addEventListener('keydown', (e) => {
  if (!currentVideo) return;
  if (e.code === 'Space') { e.preventDefault(); document.getElementById('play-btn')?.click(); }
  if (e.code === 'ArrowRight') { e.preventDefault(); currentVideo.currentTime += 10; }
  if (e.code === 'ArrowLeft') { e.preventDefault(); currentVideo.currentTime -= 10; }
  if (e.code === 'KeyF') { e.preventDefault(); document.getElementById('theater-btn')?.click(); }
});

window.addEventListener('DOMContentLoaded', () => loadCourses());
