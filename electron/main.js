const { app, BrowserWindow, ipcMain, dialog, Menu } = require('electron');
const path = require('path');
const fs = require('fs');

console.log("Main process starting...");

function createWindow() {
  // Remove the default menu bar
  Menu.setApplicationMenu(null);

  const mainWindow = new BrowserWindow({
    title: 'PlayCORE',
    width: 1200,
    height: 800,
    frame: false,
    show: false, // Don't show until ready
    backgroundColor: '#000000',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true,
      webSecurity: false
    },
    icon: path.join(__dirname, '../build/icon.png')
  });

  mainWindow.loadFile(path.join(__dirname, '../src/index.html'));

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
  });

  // IPC handlers for custom title bar
  ipcMain.on('window-minimize', () => mainWindow.minimize());
  ipcMain.on('window-maximize', () => {
    if (mainWindow.isMaximized()) mainWindow.unmaximize();
    else mainWindow.maximize();
  });
  ipcMain.on('window-close', () => mainWindow.close());
}

app.whenReady().then(() => {
  createWindow();

  app.on('activate', function () {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', function () {
  if (process.platform !== 'darwin') app.quit();
});

ipcMain.handle('get_courses', async (event) => {
  console.log("IPC: get_courses called");
  const dataDir = path.join(app.getPath('userData'), 'data');
  const regFile = path.join(dataDir, 'courses.json');
  
  if (!fs.existsSync(regFile)) return {};
  
  let changed = false;
  try {
    let courses = JSON.parse(fs.readFileSync(regFile, 'utf8'));
    for (const [id, c] of Object.entries(courses)) {
      if (fs.existsSync(c.path)) {
        // Only scan if stats don't exist yet to save time
        if (!c.stats || c.stats.total_lessons === 0) {
          const tree = scanCourseDir(c.path, c.path);
          let total = 0;
          function countLessons(nodes) {
            for (const n of nodes) {
              if (n.type === 'lesson') total++;
              else if (n.children) countLessons(n.children);
            }
          }
          countLessons(tree);
          
          c.stats = {
            total_lessons: total,
            completed_lessons: 0,
            completion_percentage: 0
          };
          changed = true;
        }
      }

      // Always update completion count from progress files (lightweight)
      let completed = 0;
      const progFile = path.join(dataDir, `prog_${id}.json`);
      if (fs.existsSync(progFile)) {
        try {
          const prog = JSON.parse(fs.readFileSync(progFile, 'utf8'));
          for (const key in prog) {
            if (prog[key].completed) completed++;
          }
        } catch(e){}
      }
      
      if (c.stats) {
        if (c.stats.completed_lessons !== completed) {
          c.stats.completed_lessons = completed;
          c.stats.completion_percentage = c.stats.total_lessons > 0 ? (completed / c.stats.total_lessons) * 100 : 0;
          changed = true;
        }
      }
    }
    
    if (changed) fs.writeFileSync(regFile, JSON.stringify(courses, null, 2));
    
    return courses;
  } catch (error) {
    console.error("Failed to read courses:", error);
    return {};
  }
});

ipcMain.handle('add_course', async (event, args) => {
  const p = args.path;
  if (!fs.existsSync(p) || !fs.statSync(p).isDirectory()) {
    throw new Error("Invalid directory path");
  }
  
  const dataDir = path.join(app.getPath('userData'), 'data');
  const regFile = path.join(dataDir, 'courses.json');
  
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }

  let courses = {};
  if (fs.existsSync(regFile)) {
    try {
      courses = JSON.parse(fs.readFileSync(regFile, 'utf8'));
    } catch(e) {}
  }
  
  const folderName = path.basename(p);
  const courseId = 'course_' + Date.now() + '_' + Math.floor(Math.random() * 1000);
  
  let thumbnailPath = null;
  if (args.thumbPath && fs.existsSync(args.thumbPath)) {
    const ext = path.extname(args.thumbPath);
    thumbnailPath = path.join(dataDir, `thumb_${courseId}${ext}`);
    fs.copyFileSync(args.thumbPath, thumbnailPath);
  }

  courses[courseId] = {
    name: folderName,
    path: p,
    thumbnail: thumbnailPath,
    added: new Date().toISOString(),
    last_accessed: null,
    accent: "var(--gold)",
    stats: {
      total_lessons: 0,
      completed_lessons: 0,
      completion_percentage: 0
    }
  };
  
  fs.writeFileSync(regFile, JSON.stringify(courses, null, 2));
  
  return courseId;
});

ipcMain.handle('delete_course', async (event, courseId) => {
  const dataDir = path.join(app.getPath('userData'), 'data');
  const regFile = path.join(dataDir, 'courses.json');
  
  if (fs.existsSync(regFile)) {
    try {
      let courses = JSON.parse(fs.readFileSync(regFile, 'utf8'));
      if (courses[courseId]) {
        delete courses[courseId];
        fs.writeFileSync(regFile, JSON.stringify(courses, null, 2));
        return { success: true };
      }
    } catch(e) {
      console.error(e);
    }
  }
  return { success: false, error: "Course not found" };
});

ipcMain.handle('clear_library', async (event) => {
  const dataDir = path.join(app.getPath('userData'), 'data');
  const regFile = path.join(dataDir, 'courses.json');
  
  try {
    if (fs.existsSync(regFile)) {
      fs.writeFileSync(regFile, JSON.stringify({}, null, 2));
    }
    // Also clear individual progress files if desired
    const files = fs.readdirSync(dataDir);
    for (const f of files) {
      if (f.startsWith('prog_') || f.startsWith('thumb_')) {
        fs.unlinkSync(path.join(dataDir, f));
      }
    }
    return { success: true };
  } catch(e) {
    console.error(e);
    return { success: false, error: e.message };
  }
});

function scanCourseDir(dirPath, rootPath) {
  const items = fs.readdirSync(dirPath, { withFileTypes: true });
  let children = [];
  
  items.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));

  for (const item of items) {
    const fullPath = path.join(dirPath, item.name);
    const relPath = path.relative(rootPath, fullPath).replace(/\\/g, '/');
    
    if (item.isDirectory()) {
      const subChildren = scanCourseDir(fullPath, rootPath);
      if (subChildren.length > 0) {
        children.push({
          type: 'folder',
          name: item.name,
          path: relPath,
          children: subChildren
        });
      }
    } else {
      const ext = path.extname(item.name).toLowerCase();
      const validExts = ['.mp4', '.mkv', '.webm', '.mp3', '.pdf', '.txt', '.html', '.md'];
      if (validExts.includes(ext)) {
        let lesson_type = 'text';
        if (['.mp4', '.mkv', '.webm'].includes(ext)) lesson_type = 'video';
        else if (['.mp3'].includes(ext)) lesson_type = 'audio';
        
        children.push({
          type: 'lesson',
          name: item.name.replace(/\.[^/.]+$/, ""),
          path: relPath,
          fullPath: fullPath,
          lesson_type: lesson_type,
          file: relPath
        });
      }
    }
  }
  return children;
}

ipcMain.handle('get_course_content', async (event, courseId) => {
  const dataDir = path.join(app.getPath('userData'), 'data');
  const regFile = path.join(dataDir, 'courses.json');
  
  if (!fs.existsSync(regFile)) return null;
  
  try {
    let courses = JSON.parse(fs.readFileSync(regFile, 'utf8'));
    const course = courses[courseId];
    if (!course || !fs.existsSync(course.path)) return null;
    
    // Read progress if it exists
    const progFile = path.join(dataDir, `prog_${courseId}.json`);
    let progress = {};
    if (fs.existsSync(progFile)) {
      try { progress = JSON.parse(fs.readFileSync(progFile, 'utf8')); } catch(e) {}
    }

    const tree = scanCourseDir(course.path, course.path);
    return {
      course: course,
      tree: tree,
      progress: progress
    };
  } catch(e) {
    console.error(e);
    return null;
  }
});

ipcMain.handle('save_progress', async (event, args) => {
  const { courseId, lessonPath, completed, progress_seconds } = args;
  const dataDir = path.join(app.getPath('userData'), 'data');
  const progFile = path.join(dataDir, `prog_${courseId}.json`);
  
  let progress = {};
  if (fs.existsSync(progFile)) {
    try { progress = JSON.parse(fs.readFileSync(progFile, 'utf8')); } catch(e) {}
  }
  
  if (!progress[lessonPath]) {
    progress[lessonPath] = { completed: false, progress_seconds: 0 };
  }
  
  if (completed !== undefined) progress[lessonPath].completed = completed;
  if (progress_seconds !== undefined) progress[lessonPath].progress_seconds = progress_seconds;
  
  fs.writeFileSync(progFile, JSON.stringify(progress, null, 2));
  return { success: true };
});

ipcMain.handle('update_last_lesson', async (event, args) => {
  const { courseId, lessonPath } = args;
  const dataDir = path.join(app.getPath('userData'), 'data');
  const regFile = path.join(dataDir, 'courses.json');
  
  if (fs.existsSync(regFile)) {
    try {
      let courses = JSON.parse(fs.readFileSync(regFile, 'utf8'));
      if (courses[courseId]) {
        courses[courseId].last_lesson = lessonPath;
        fs.writeFileSync(regFile, JSON.stringify(courses, null, 2));
        return { success: true };
      }
    } catch(e) {
      console.error("Failed to update last lesson", e);
    }
  }
  return { success: false };
});

ipcMain.handle('read_file', async (event, filePath) => {
  if (!fs.existsSync(filePath)) return null;
  try {
    return fs.readFileSync(filePath, 'utf8');
  } catch (e) {
    console.error(e);
    return null;
  }
});

ipcMain.handle('find_subtitle', async (event, videoPath) => {
  try {
    const dir = path.dirname(videoPath);
    const baseName = path.basename(videoPath, path.extname(videoPath)).toLowerCase();
    
    if (!fs.existsSync(dir)) return null;
    
    const files = fs.readdirSync(dir);
    
    // Find any file that starts with the base name and is a subtitle
    const found = files.find(f => {
      const fLow = f.toLowerCase();
      return fLow.startsWith(baseName) && (fLow.endsWith('.srt') || fLow.endsWith('.vtt'));
    });
    
    if (found) {
      return path.join(dir, found);
    }
  } catch(e) {
    console.error("Fuzzy search failed", e);
  }
  return null;
});

ipcMain.handle('read_subtitle', async (event, filePath) => {
  if (fs.existsSync(filePath)) {
    try {
      return fs.readFileSync(filePath, 'utf8');
    } catch(e) {
      console.error("Failed to read subtitle", e);
    }
  }
  return null;
});

ipcMain.handle('dialog_open', async (event, options) => {
  const result = await dialog.showOpenDialog(BrowserWindow.getFocusedWindow(), {
    properties: options.directory ? ['openDirectory'] : ['openFile'],
    filters: options.filters || []
  });
  
  if (result.canceled) {
    return null;
  } else {
    return result.filePaths[0];
  }
});
