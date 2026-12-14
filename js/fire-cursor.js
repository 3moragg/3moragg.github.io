(function () {
    'use strict';

    if (!window.matchMedia || !window.matchMedia('(pointer: fine)').matches) return;

    var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var SCALE = 1.35;
    var POINTS = [[0, 0], [0, 17], [4.5, 13], [7.5, 20], [10, 19], [7, 12], [13, 12]];
    var TEXT_SELECTOR = 'input[type="text"], input[type="search"], input[type="email"], input[type="url"], textarea, [contenteditable="true"]';

    var canvas = document.createElement('canvas');
    canvas.id = 'fireCursor';
    canvas.setAttribute('aria-hidden', 'true');
    document.body.appendChild(canvas);
    var ctx = canvas.getContext('2d');
    var dpr = 1;

    function resize() {
        dpr = window.devicePixelRatio || 1;
        canvas.width = Math.round(window.innerWidth * dpr);
        canvas.height = Math.round(window.innerHeight * dpr);
    }
    resize();
    window.addEventListener('resize', resize);

    // Edges with outward normals (computed from polygon orientation).
    var area = 0;
    POINTS.forEach(function (p, i) {
        var q = POINTS[(i + 1) % POINTS.length];
        area += p[0] * q[1] - q[0] * p[1];
    });
    var orient = area > 0 ? 1 : -1;
    var edges = POINTS.map(function (p, i) {
        var q = POINTS[(i + 1) % POINTS.length];
        var dx = q[0] - p[0], dy = q[1] - p[1];
        var len = Math.hypot(dx, dy);
        return { p: p, q: q, len: len, nx: orient * dy / len, ny: -orient * dx / len };
    });
    var totalLen = edges.reduce(function (a, e) { return a + e.len; }, 0);

    function pickEdge() {
        var r = Math.random() * totalLen;
        for (var i = 0; i < edges.length; i++) {
            r -= edges[i].len;
            if (r <= 0) return edges[i];
        }
        return edges[0];
    }

    var mouse = { x: -100, y: -100, visible: false };
    var particles = [];
    var last = performance.now();

    document.addEventListener('mousemove', function (e) {
        mouse.x = e.clientX;
        mouse.y = e.clientY;
        var t = e.target;
        mouse.visible = !(t && t.closest && t.closest(TEXT_SELECTOR));
    }, { passive: true });
    document.documentElement.addEventListener('mouseleave', function () { mouse.visible = false; });
    document.documentElement.addEventListener('mouseenter', function () { mouse.visible = true; });

    function spawn(count) {
        for (var i = 0; i < count; i++) {
            var e = pickEdge();
            var t = Math.random();
            var x = (e.p[0] + (e.q[0] - e.p[0]) * t) * SCALE;
            var y = (e.p[1] + (e.q[1] - e.p[1]) * t) * SCALE;
            var speed = 8 + Math.random() * 22;
            particles.push({
                x: x + e.nx * 1.5,
                y: y + e.ny * 1.5,
                vx: e.nx * speed + (Math.random() - 0.5) * 10,
                vy: e.ny * speed - (28 + Math.random() * 40),
                life: 0,
                max: 0.35 + Math.random() * 0.4,
                r: 1.6 + Math.random() * 2.2,
                phase: Math.random() * Math.PI * 2
            });
        }
    }

    function drawArrow() {
        ctx.beginPath();
        POINTS.forEach(function (p, i) {
            var x = p[0] * SCALE, y = p[1] * SCALE;
            if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        });
        ctx.closePath();
        ctx.fillStyle = '#000';
        ctx.fill();
    }

    function frame(now) {
        var dt = Math.min(0.05, (now - last) / 1000);
        last = now;

        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.setTransform(dpr, 0, 0, dpr, mouse.x * dpr, mouse.y * dpr);

        if (mouse.visible) {
            if (!reduceMotion) spawn(4);

            ctx.globalCompositeOperation = 'lighter';
            for (var i = particles.length - 1; i >= 0; i--) {
                var p = particles[i];
                p.life += dt;
                if (p.life >= p.max) { particles.splice(i, 1); continue; }
                var k = p.life / p.max;
                p.x += (p.vx + Math.sin(p.phase + p.life * 18) * 8) * dt;
                p.y += p.vy * dt;
                var r = p.r * (1 - k * 0.85);
                var a = (1 - k) * 0.9;
                var g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r * 2);
                g.addColorStop(0, 'rgba(255,255,255,' + a + ')');
                g.addColorStop(0.5, 'rgba(255,255,255,' + a * 0.45 + ')');
                g.addColorStop(1, 'rgba(255,255,255,0)');
                ctx.fillStyle = g;
                ctx.beginPath();
                ctx.arc(p.x, p.y, r * 2, 0, Math.PI * 2);
                ctx.fill();
            }
            ctx.globalCompositeOperation = 'source-over';
            drawArrow();
        } else {
            particles.length = 0;
        }
        requestAnimationFrame(frame);
    }

    document.documentElement.classList.add('has-fire-cursor');
    requestAnimationFrame(frame);
})();
