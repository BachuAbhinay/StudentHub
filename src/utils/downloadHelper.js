export const downloadFromBase64 = (base64DataUrl, fileName) => {
  const link = document.createElement('a');
  link.href = base64DataUrl;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
};
