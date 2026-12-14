function hideLoadingScreen() {
    const loadingScreen = document.getElementById('loadingScreen');
    loadingScreen.classList.add('hidden');
    setTimeout(() => {
        loadingScreen.style.display = 'none';
        document.body.style.opacity = '1';
        document.body.classList.add('loaded');
        window.scrollTo(0, 0);
    }, 500);
}

function showLoadingScreen() {
    const loadingScreen = document.getElementById('loadingScreen');
    loadingScreen.style.display = 'flex';
    loadingScreen.classList.remove('hidden');
}

function initializeNavigation() {
    const menuToggle = document.getElementById('menuToggle');
    const navMenu = document.getElementById('navMenu');
    const navLinks = document.querySelectorAll('.nav-link');

    function toggleMenu() {
        navMenu.style.setProperty('--menu-x', `${menuToggle.offsetLeft + menuToggle.offsetWidth / 2 - navMenu.offsetLeft}px`);
        navMenu.style.setProperty('--menu-y', `${menuToggle.offsetTop + menuToggle.offsetHeight / 2 - navMenu.offsetTop}px`);
        navMenu.offsetHeight;
        navMenu.classList.toggle('active');
        if (navMenu.classList.contains('active')) {
            menuToggle.innerHTML = '<span class="material-symbols-outlined">close</span>';
        } else {
            menuToggle.innerHTML = '<span class="material-symbols-outlined">menu</span>';
        }
    }

    menuToggle.addEventListener('click', toggleMenu);

    const sections = [...navLinks]
        .map(link => document.getElementById(link.getAttribute('data-section')))
        .filter(Boolean);
    const scrollOffset = 100;
    let lockedSection = null;
    let unlockTimer = null;
    let scrollFrame = null;

    function setActiveSection(id) {
        navLinks.forEach(link => {
            link.classList.toggle('active', link.getAttribute('data-section') === id);
        });
    }

    function updateActiveFromScroll() {
        scrollFrame = null;
        if (lockedSection || !sections.length) return;
        let current = sections[0].id;
        sections.forEach(section => {
            if (section.getBoundingClientRect().top <= scrollOffset + 20) current = section.id;
        });
        const atBottom = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2;
        if (atBottom && window.scrollY > 0) current = sections[sections.length - 1].id;
        setActiveSection(current);
    }

    function unlockAfterScroll() {
        clearTimeout(unlockTimer);
        unlockTimer = setTimeout(() => {
            lockedSection = null;
        }, 150);
    }

    navLinks.forEach(link => {
        link.addEventListener('click', function (e) {
            e.preventDefault();
            const targetSection = this.getAttribute('data-section');
            lockedSection = targetSection;
            setActiveSection(targetSection);
            clearTimeout(unlockTimer);
            unlockTimer = setTimeout(() => {
                lockedSection = null;
            }, 1200);
            if (targetSection === 'home') {
                window.scrollTo({ top: 0, behavior: 'smooth' });
            } else {
                const section = document.getElementById(targetSection);
                if (section) {
                    const offsetTop = section.getBoundingClientRect().top + window.scrollY - scrollOffset;
                    window.scrollTo({ top: Math.max(0, offsetTop), behavior: 'smooth' });
                }
            }
            if (window.innerWidth <= 768) toggleMenu();
        });
    });

    window.addEventListener('scroll', () => {
        if (lockedSection) {
            unlockAfterScroll();
            return;
        }
        if (!scrollFrame) scrollFrame = requestAnimationFrame(updateActiveFromScroll);
    }, { passive: true });
    window.addEventListener('resize', updateActiveFromScroll);
    updateActiveFromScroll();
}

function updateContainerLayout() {
    const container = document.querySelector('.container');
    const spotifyCard = document.getElementById('spotifyCard');
    const lyricsCard = document.getElementById('lyricsCard');
    const activitiesContainer = document.getElementById('activitiesContainer');
    if (!container || !spotifyCard || !activitiesContainer) return;
    const bodyStyle = window.getComputedStyle(document.body);
    const available = document.body.clientWidth - parseFloat(bodyStyle.paddingLeft) - parseFloat(bodyStyle.paddingRight);
    const columnWidth = 400;
    const columnGap = 10;
    const hasActivities = activitiesContainer.children.length > 0;
    const hasSpotify = spotifyCard.classList.contains('spotify-active');
    const hasLyrics = !!lyricsCard && lyricsCard.classList.contains('lyrics-active');
    const profileColumn = container.querySelector('.profile-column');
    const statusColumn = container.querySelector('.status-column');
    if (profileColumn && statusColumn) {
        const target = hasActivities ? profileColumn : statusColumn;
        if (spotifyCard.parentElement !== target) {
            target.appendChild(spotifyCard);
        }
        if (lyricsCard && profileColumn && statusColumn) {
            if (lyricsCard.parentElement !== statusColumn) {
                statusColumn.appendChild(lyricsCard);
            }
        }
    }
    const maxColumns = Math.max(1, Math.floor((available + columnGap) / (columnWidth + columnGap)));
    const columns = (hasActivities || hasSpotify || hasLyrics) && maxColumns >= 2 ? 2 : 1;
    const rows = columns === 2 ? 1 : 2;
    container.style.setProperty('--smart-columns', String(columns));
    container.style.setProperty('--smart-rows', String(rows));
}

function initializeRipples() {
    const rippleTargets = '.listen-along-btn, .nav-link, .menu-toggle, .dropdown-btn, .dropdown-content a, .btn-source, .btn-live, .pagination-btn, .app-icon, .activity-button, .games-list li, .theme-btn, .theme-icon-btn, .theme-tab, .theme-segment, .theme-list-row, .theme-style, .theme-role';

    document.addEventListener('pointerdown', function (event) {
        const target = event.target.closest(rippleTargets);
        if (!target || target.disabled || target.classList.contains('disabled')) return;
        const rect = target.getBoundingClientRect();
        const x = event.clientX - rect.left;
        const y = event.clientY - rect.top;
        const radius = Math.hypot(Math.max(x, rect.width - x), Math.max(y, rect.height - y));
        const circle = document.createElement('span');
        circle.className = 'ripple-effect';
        circle.style.width = circle.style.height = `${radius * 2}px`;
        circle.style.left = `${x - radius}px`;
        circle.style.top = `${y - radius}px`;
        circle.addEventListener('animationend', () => circle.remove());
        target.appendChild(circle);
    });
}

function initializeTextareaCursor() {
    function updateCursor(event, element) {
        const rect = element.getBoundingClientRect();
        const corner = 22;
        const scrollbar = 18;
        if (event.clientX >= rect.right - corner && event.clientY >= rect.bottom - corner) {
            element.style.setProperty('cursor', "se-resize", 'important');
            return;
        }
        if (element.scrollHeight > element.clientHeight + 1 && event.clientX >= rect.right - scrollbar) {
            element.style.setProperty('cursor', "ns-resize", 'important');
            return;
        }
        element.style.setProperty('cursor', "text", 'important');
    }
    document.addEventListener('mousemove', function (event) {
        document.querySelectorAll('.theme-textarea').forEach(function (element) {
            const rect = element.getBoundingClientRect();
            if (event.clientX >= rect.left && event.clientX <= rect.right && event.clientY >= rect.top && event.clientY <= rect.bottom) {
                updateCursor(event, element);
            }
        });
    });
}

function getSafeExternalUrl(url) {
    try {
        const parsed = new URL(url, window.location.href);
        return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.href : '#';
    } catch (error) {
        return '#';
    }
}

function initializeGameLinks() {
    document.querySelectorAll('.games-list li[data-href]').forEach(item => {
        const open = () => window.open(item.dataset.href, '_blank', 'noopener');
        item.addEventListener('click', open);
        item.addEventListener('keydown', event => {
            if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                open();
            }
        });
    });
}

function updateNavbarScrollState() {
    const navbar = document.querySelector('.navbar');
    if (!navbar) return;
    navbar.classList.toggle('scrolled', window.scrollY > 24);
}
