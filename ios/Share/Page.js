/* Runs inside the page you share from Safari. Collects what describes it (title, summary, author, pictures, address) and nothing else:
   no text you typed, no cookies, not the whole page. Tank reads the result on your own server. */
var TankPage = function () {};
TankPage.prototype = {
  run: function (a) {
    var out = { url: document.URL, html: '' };
    try {
      var esc = function (s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;'); }, h = [], b = [], n = 0, i, e, k, v;
      var all = document.querySelectorAll('meta[content]');
      for (i = 0; i < all.length && n < 80; i++) { e = all[i]; k = e.getAttribute('property') || e.getAttribute('name') || ''; if (/^(og:|twitter:|article:author$|author$|description$)/i.test(k)) { h.push('<meta property="' + esc(k) + '" content="' + esc(e.getAttribute('content').slice(0, 4000)) + '">'); n++; } }
      e = document.querySelector('link[rel="canonical"]'); if (e && e.href) h.push('<link rel="canonical" href="' + esc(e.href) + '">');
      all = document.querySelectorAll('link[rel~="icon"], link[rel^="apple-touch-icon"]');
      for (i = 0; i < all.length && i < 8; i++) if (/^https?:/.test(all[i].href)) h.push('<link rel="' + esc(all[i].rel) + '" sizes="' + esc(all[i].getAttribute('sizes') || '') + '" type="' + esc(all[i].type || '') + '" href="' + esc(all[i].href) + '">');
      all = document.querySelectorAll('script[type="application/ld+json"]');
      for (i = 0, n = 0; i < all.length && n < 300000; i++) { v = all[i].textContent.replace(/<\//g, '<\\/'); if (v.length < 200000) { h.push('<script type="application/ld+json">' + v + '</' + 'script>'); n += v.length; } }
      e = document.querySelector('h1'); if (e) b.push('<h1>' + esc(e.textContent.trim().slice(0, 300)) + '</h1>');
      /* A short sample, only to recognise a page that is empty or asks whether you are human. */
      if (!document.querySelector('meta[property="og:title"]')) b.push('<p>' + esc((document.body ? document.body.innerText : '').replace(/\s+/g, ' ').slice(0, 2500)) + '</p>');
      /* Older recipe pages mark their ingredients and steps in the text instead. */
      all = document.querySelectorAll('[itemprop~="recipeIngredient"], [itemprop~="ingredients"], [itemprop~="recipeInstructions"], [itemprop~="recipeYield"], [itemprop~="totalTime"]');
      for (i = 0; i < all.length && i < 200; i++) { e = all[i]; v = e.querySelectorAll('li'); k = v.length ? Array.prototype.map.call(v, function (x) { return '<li>' + esc(x.textContent.trim().slice(0, 2000)) + '</li>'; }).join('') : esc(e.textContent.trim().slice(0, 4000)); b.push('<div itemprop="' + esc(e.getAttribute('itemprop')) + '" datetime="' + esc(e.getAttribute('datetime') || '') + '" content="' + esc(e.getAttribute('content') || '') + '">' + k + '</div>'); }
      all = document.images; b.push('<main>');
      for (i = 0, n = 0; i < all.length && n < 12; i++) { e = all[i]; v = e.currentSrc || e.src; if (!/^https?:/.test(v) || e.naturalWidth < 300 || e.naturalHeight < 200 || (e.closest && e.closest('nav, header, footer, aside'))) continue; b.push('<img src="' + esc(v) + '" width="' + e.naturalWidth + '" alt="' + esc((e.alt || '').slice(0, 300)) + '">'); n++; }
      b.push('</main>');
      out.html = '<html><head><title>' + esc(document.title) + '</title>' + h.join('') + '</head><body>' + b.join('') + '</body></html>';
    } catch (x) { /* The address alone is enough to save the link. */ }
    a.completionFunction(out);
  }
};
var ExtensionPreprocessingJS = new TankPage();
