import React, { useRef, useState } from 'react';
import { Upload, Video, Loader2, Image as ImageIcon } from 'lucide-react';
import toast from 'react-hot-toast';
import { useAuth } from '../../contexts/AuthContext';
import { useStorage } from '../../hooks/useStorage';

export interface DeviceUploadButtonProps {
  onUploaded: (url: string) => void;
  accept?: string;
  label?: string;
  size?: 'sm' | 'md' | 'lg';
  variant?: 'primary' | 'secondary' | 'compact' | 'ghost';
  folder?: string;
  className?: string;
  title?: string;
  iconOnly?: boolean;
}

export const DeviceUploadButton: React.FC<DeviceUploadButtonProps> = ({
  onUploaded,
  accept = 'image/*',
  label = 'Upload from Device',
  size = 'md',
  variant = 'secondary',
  folder = 'homepage',
  className = '',
  title,
  iconOnly = false,
}) => {
  const { currentUser } = useAuth();
  const { uploadFile } = useStorage();
  const [isUploading, setIsUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    // Reset so user can pick the same file again if desired
    e.target.value = '';

    const isVideo = file.type.startsWith('video/');
    const isImage = file.type.startsWith('image/');
    if (!isImage && !isVideo) {
      toast.error('Please choose a valid image or video file.');
      return;
    }

    const maxSize = isVideo ? 200 * 1024 * 1024 : 25 * 1024 * 1024;
    if (file.size > maxSize) {
      toast.error(`File is too large. Max ${isVideo ? '200MB' : '25MB'} allowed.`);
      return;
    }

    setIsUploading(true);
    setProgress(0);
    const toastId = toast.loading(`Uploading ${file.name}...`);

    try {
      const sanitizedName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
      const uploadPath = `media/${currentUser?.id || 'admin'}/${folder}/${Date.now()}_${sanitizedName}`;

      const downloadUrl = await uploadFile(file, uploadPath, (pct) => {
        setProgress(pct);
      });

      toast.success('Uploaded successfully! 🎉', { id: toastId });
      onUploaded(downloadUrl);
    } catch (err: unknown) {
      console.error('File upload failed:', err);
      const msg = err instanceof Error ? err.message : 'Upload failed';
      toast.error(msg, { id: toastId });
    } finally {
      setIsUploading(false);
      setProgress(0);
    }
  };

  const baseStyles =
    'inline-flex items-center justify-center gap-1.5 font-bold transition-all disabled:opacity-50 disabled:pointer-events-none active:scale-95 cursor-pointer shrink-0';

  let variantStyles =
    'bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 hover:border-[#F25129]/40 hover:text-[#F25129] shadow-xs';
  if (variant === 'primary') {
    variantStyles =
      'bg-gradient-to-r from-[#F25129] to-[#FF825C] hover:from-[#E0451F] hover:to-[#F25129] text-white shadow-md hover:shadow-lg';
  } else if (variant === 'compact') {
    variantStyles =
      'bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 hover:text-[#F25129]';
  } else if (variant === 'ghost') {
    variantStyles = 'bg-transparent hover:bg-slate-100 text-slate-500 hover:text-[#F25129]';
  }

  let sizeStyles = 'px-3 py-1.5 text-xs rounded-xl';
  if (size === 'sm') {
    sizeStyles = 'px-2 py-1 text-[11px] rounded-lg';
  } else if (size === 'lg') {
    sizeStyles = 'px-4 py-2.5 text-sm rounded-xl';
  }

  const isVideoAccept = accept.includes('video');

  return (
    <>
      <input
        ref={fileInputRef}
        type="file"
        accept={accept}
        onChange={handleFileChange}
        className="hidden"
      />
      <button
        type="button"
        disabled={isUploading}
        onClick={() => fileInputRef.current?.click()}
        className={`${baseStyles} ${variantStyles} ${sizeStyles} ${className}`}
        title={title || label}
      >
        {isUploading ? (
          <>
            <Loader2 className="w-3.5 h-3.5 animate-spin text-current" />
            {!iconOnly && <span>{progress > 0 ? `${progress}%` : 'Uploading...'}</span>}
          </>
        ) : (
          <>
            {isVideoAccept ? (
              <Video className="w-3.5 h-3.5 text-current" />
            ) : (
              <Upload className="w-3.5 h-3.5 text-current" />
            )}
            {!iconOnly && <span>{label}</span>}
          </>
        )}
      </button>
    </>
  );
};
export default DeviceUploadButton;
