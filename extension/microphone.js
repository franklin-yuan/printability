const allow = document.getElementById('allow');
const result = document.getElementById('result');
allow.onclick = async () => {
  allow.disabled = true;
  result.textContent = 'If Chrome asks for microphone access, choose Allow.';
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    stream.getTracks().forEach(track => track.stop());
    allow.textContent = 'Check again';
    result.textContent = 'Microphone access works. Close this tab and return to Printability Voice.';
  } catch (error) {
    allow.textContent = 'Try again';
    const messages = {
      NotAllowedError: 'Chrome blocked access. Check the microphone permission for this tab and your system privacy settings. On a managed computer, ask your administrator about microphone access.',
      NotFoundError: 'No microphone found. Connect or enable a microphone, then try again.',
      NotReadableError: 'Chrome could not read the microphone. Close other apps using it and try again.'
    };
    result.textContent = messages[error.name] || 'Could not check microphone access. Check the input device and its permissions, then try again.';
  } finally {
    allow.disabled = false;
  }
};
