window.NJ = window.NJ || {};

(function (NJ) {
    'use strict';

    function boot() {
        const hasSave = NJ.game.load();
        if (!hasSave) NJ.game.s = null;
        NJ.render.init(document.getElementById('map'));
        NJ.ui.init();
        if (hasSave) NJ.ui.refresh(true);
        NJ.ui.intro(hasSave);

        let last = performance.now();
        let saveAt = 0;
        function frame(now) {
            const dt = (now - last) / 1000;
            last = now;
            NJ.game.update(dt);
            NJ.render.draw(now / 1000);
            NJ.ui.refresh(false);
            if (now > saveAt && NJ.game.s && !NJ.game.blocked) { NJ.game.save(); saveAt = now + 5000; }
            requestAnimationFrame(frame);
        }
        requestAnimationFrame(frame);

        let resizeTimer = null;
        window.addEventListener('resize', () => {
            clearTimeout(resizeTimer);
            resizeTimer = setTimeout(() => NJ.render.resize(), 120);
        });
        window.addEventListener('beforeunload', () => { if (NJ.game.s && !NJ.game.blocked) NJ.game.save(); });
        NJ.ready = true;
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
    else boot();
})(window.NJ);
