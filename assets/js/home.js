document.querySelectorAll('[data-start]').forEach((button) => {
  button.onclick = () => location.assign('pages/auth/auth.html');
});
document.querySelector('[data-explore]').onclick = () =>
  document.getElementById('services').scrollIntoView();
