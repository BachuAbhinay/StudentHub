import { ref, set, get } from "firebase/database";
import { rtdb } from "./config";

export const hashFile = async (file) => {
  const arrayBuffer = await file.arrayBuffer();
  const hashBuffer = await crypto.subtle.digest("SHA-256", arrayBuffer);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  const hashHex = hashArray.map(b => b.toString(16).padStart(2, "0")).join("");
  return hashHex;
};

export const fileToBase64 = (file) => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = () => resolve(reader.result);
    reader.onerror = (error) => reject(error);
  });
};

export const uploadFile = async (file, studentId, submissionId, category = "Certificates") => {
  // 700KB size limit
  if (file.size > 716800) {
    throw new Error("File exceeds 700KB limit. Please compress the file and try again.");
  }

  const sha256Hash = await hashFile(file);
  const base64String = await fileToBase64(file);
  
  const rtdbPath = `files/${studentId}/${submissionId}`;
  
  await set(ref(rtdb, rtdbPath), {
    fileName: file.name,
    fileType: file.type,
    base64: base64String,
    category,
    uploadedAt: Date.now()
  });

  return {
    sha256Hash,
    fileName: file.name,
    fileType: file.type,
    rtdbPath
  };
};

export const getFile = async (rtdbPath) => {
  const snapshot = await get(ref(rtdb, rtdbPath));
  if (snapshot.exists()) {
    return snapshot.val();
  }
  return null;
};

export const getStudentFiles = async (studentId) => {
  const snapshot = await get(ref(rtdb, `files/${studentId}`));
  if (snapshot.exists()) {
    const data = snapshot.val();
    return Object.entries(data).map(([submissionId, fileData]) => ({
      submissionId,
      fileName: fileData.fileName,
      fileType: fileData.fileType,
      category: fileData.category || "Certificates"
    }));
  }
  return [];
};
