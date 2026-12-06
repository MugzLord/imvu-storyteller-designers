// "Preview" ribbon: the new site is not official until the admins approve it.
(function () {
  var bar = document.createElement('div');
  bar.setAttribute('role', 'note');
  bar.style.cssText = 'background:#fde68a;color:#422006;font:13px/1.4 system-ui,sans-serif;text-align:center;padding:7px 12px';
  bar.textContent = '🚧 Preview: under construction and waiting for admin approval. Not official until further notice. Browse around and suggest away!';
  if (document.body) document.body.prepend(bar); else addEventListener('DOMContentLoaded', function () { document.body.prepend(bar); });
})();
