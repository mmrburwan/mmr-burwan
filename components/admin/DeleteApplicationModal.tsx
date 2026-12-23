import React, { useState, useEffect } from 'react';
import Modal from '../ui/Modal';
import Button from '../ui/Button';
import Input from '../ui/Input';
import { Trash2, AlertTriangle, RefreshCw } from 'lucide-react';

interface DeleteApplicationModalProps {
    isOpen: boolean;
    onClose: () => void;
    onConfirm: () => Promise<void>;
    groomName?: string;
    brideName?: string;
    applicationId: string;
    status?: string;
    applicationType?: 'marriage' | 'divorce';
    mode?: 'trash' | 'permanent';
    requireCaptcha?: boolean;
}

const DeleteApplicationModal: React.FC<DeleteApplicationModalProps> = ({
    isOpen,
    onClose,
    onConfirm,
    groomName,
    brideName,
    applicationId,
    status,
    applicationType = 'marriage',
    mode = 'trash',
    requireCaptcha = true,
}) => {
    const [isDeleting, setIsDeleting] = useState(false);
    const [captchaCode, setCaptchaCode] = useState('');
    const [typedCaptcha, setTypedCaptcha] = useState('');
    const [captchaError, setCaptchaError] = useState('');

    const generateCaptcha = () => {
        const code = Math.floor(1000 + Math.random() * 9000).toString();
        setCaptchaCode(code);
        setCaptchaError('');
        return code;
    };

    useEffect(() => {
        if (isOpen) {
            setTypedCaptcha('');
            setCaptchaError('');
            if (requireCaptcha) {
                generateCaptcha();
            }
        }
    }, [isOpen, requireCaptcha]);

    const handleConfirm = async (e?: React.FormEvent) => {
        if (e) e.preventDefault();

        if (requireCaptcha && typedCaptcha.trim() !== captchaCode) {
            setCaptchaError('Incorrect verification code. Please enter the 4-digit code shown.');
            generateCaptcha();
            setTypedCaptcha('');
            return;
        }

        setCaptchaError('');
        setIsDeleting(true);
        try {
            await onConfirm();
            setTypedCaptcha('');
            setCaptchaError('');
            onClose();
        } catch (error) {
            console.error('Failed to delete application:', error);
        } finally {
            setIsDeleting(false);
        }
    };

    const handleClose = () => {
        if (isDeleting) return;
        setTypedCaptcha('');
        setCaptchaError('');
        onClose();
    };

    const isPermanent = mode === 'permanent';
    const isDivorce = applicationType === 'divorce';
    const statusLabel = status ? status.replace(/_/g, ' ') : 'Unverified';

    return (
        <Modal
            isOpen={isOpen}
            onClose={handleClose}
            title={isPermanent ? 'Permanently Delete Application' : 'Move Application to Trash'}
            size="sm"
        >
            <form onSubmit={handleConfirm} className="space-y-4 sm:space-y-5">
                {/* Warning Icon & Message */}
                <div className="flex flex-col items-center text-center space-y-3">
                    <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-full bg-red-50 border border-red-200 flex items-center justify-center">
                        <AlertTriangle className="w-6 h-6 sm:w-7 sm:h-7 text-red-600" />
                    </div>
                    <div className="space-y-1 sm:space-y-1.5">
                        <h3 className="text-base sm:text-lg font-semibold text-gray-900">
                            {isPermanent ? 'Confirm Permanent Deletion' : 'Confirm Move to Trash'}
                        </h3>
                        <p className="text-xs sm:text-sm text-gray-600">
                            {isPermanent ? (
                                <>
                                    Are you sure you want to permanently delete this application? This action{' '}
                                    <span className="text-red-600 font-semibold">cannot be undone</span>.
                                </>
                            ) : (
                                <>
                                    Are you sure you want to delete this unverified {isDivorce ? 'divorce' : 'marriage'} application? It will be stored in{' '}
                                    <span className="text-amber-700 font-semibold">Trash for 30 days</span> before permanent deletion.
                                </>
                            )}
                        </p>
                    </div>
                </div>

                {/* Application Details */}
                <div className="bg-gray-50 rounded-xl p-3 sm:p-4 border border-gray-100">
                    <p className="text-[10px] sm:text-xs text-gray-500 uppercase tracking-wide mb-2">Application Details</p>
                    <div className="space-y-2">
                        <div className="flex justify-between items-center gap-2 text-[11px] sm:text-sm">
                            <span className="text-gray-600 shrink-0">ID:</span>
                            <span className="font-mono text-gray-900 font-medium truncate">{applicationId}</span>
                        </div>
                        {(groomName || brideName) && (
                            <div className="flex justify-between items-center gap-2 text-[11px] sm:text-sm">
                                <span className="text-gray-600 shrink-0">{isDivorce ? 'Husband & Wife:' : 'Couple:'}</span>
                                <span className="font-medium text-gray-900 truncate">
                                    {groomName || 'N/A'} & {brideName || 'N/A'}
                                </span>
                            </div>
                        )}
                        <div className="flex justify-between items-center text-[11px] sm:text-sm">
                            <span className="text-gray-600">Type:</span>
                            <span className="font-medium text-gray-900 capitalize">{applicationType}</span>
                        </div>
                        <div className="flex justify-between items-center text-[11px] sm:text-sm">
                            <span className="text-gray-600">Status:</span>
                            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-medium bg-gray-100 text-gray-800 border border-gray-200 uppercase">
                                {statusLabel}
                            </span>
                        </div>
                    </div>
                </div>

                {/* 4-Digit Captcha Validation (Same method as Agent Enable / Disable) */}
                {requireCaptcha && (
                    <div className="p-3.5 sm:p-4 bg-gray-50 border border-gray-200 rounded-xl space-y-2.5">
                        <div className="flex items-center justify-between">
                            <label className="block text-xs font-semibold text-gray-700 uppercase tracking-wider">
                                Security Verification
                            </label>
                            <button
                                type="button"
                                onClick={generateCaptcha}
                                className="flex items-center gap-1 text-xs text-red-700 hover:text-red-800 font-medium transition-colors"
                                title="Generate new code"
                            >
                                <RefreshCw size={13} />
                                <span>Change code</span>
                            </button>
                        </div>

                        <p className="text-xs text-gray-500">
                            Type the 4-digit code shown below to confirm {isPermanent ? 'permanently deleting' : 'deleting'} this application:
                        </p>

                        <div className="flex items-center gap-3">
                            {/* CAPTCHA badge display */}
                            <div className="select-none px-4 py-2 bg-gradient-to-r from-red-100 via-gray-100 to-red-50 border-2 border-dashed border-red-300 rounded-lg shadow-inner font-mono text-2xl font-black tracking-[0.35em] text-gray-800 flex items-center justify-center">
                                <span className="line-through decoration-red-500/60 decoration-2 select-none">
                                    {captchaCode}
                                </span>
                            </div>

                            {/* Input */}
                            <div className="flex-1">
                                <Input
                                    type="text"
                                    inputMode="numeric"
                                    maxLength={4}
                                    value={typedCaptcha}
                                    onChange={(e) => {
                                        setTypedCaptcha(e.target.value.replace(/\D/g, '').slice(0, 4));
                                        if (captchaError) setCaptchaError('');
                                    }}
                                    placeholder="4-digit code"
                                    className="text-center font-mono text-lg font-bold tracking-widest"
                                    autoFocus
                                    required
                                />
                            </div>
                        </div>

                        {captchaError && (
                            <p className="text-xs font-medium text-red-600 flex items-center gap-1 pt-1">
                                <AlertTriangle size={13} className="shrink-0" />
                                {captchaError}
                            </p>
                        )}
                    </div>
                )}

                <p className="text-[10px] sm:text-xs text-gray-500 italic text-center">
                    {isPermanent
                        ? 'Note: This will permanently remove the application record and associated data from the system.'
                        : 'Note: You can restore this application from the Trash tab within 30 days. After 30 days, it will be permanently deleted.'}
                </p>

                {/* Action Buttons */}
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 sm:gap-3 pt-3 sm:pt-4 border-t border-gray-200">
                    <Button
                        type="submit"
                        variant="primary"
                        isLoading={isDeleting}
                        disabled={isDeleting || (requireCaptcha && typedCaptcha.length !== 4)}
                        className="flex-1 !text-xs sm:!text-sm !bg-red-600 hover:!bg-red-700 !border-red-600 text-white font-semibold shadow-sm"
                        size="sm"
                    >
                        <Trash2 size={14} className="sm:w-4 sm:h-4 mr-1 sm:mr-2" />
                        <span>{isPermanent ? 'Delete Permanently' : 'Move to Trash'}</span>
                    </Button>
                    <Button
                        type="button"
                        variant="ghost"
                        onClick={handleClose}
                        disabled={isDeleting}
                        className="flex-1 !text-xs sm:!text-sm hover:bg-gray-100"
                        size="sm"
                    >
                        Cancel
                    </Button>
                </div>
            </form>
        </Modal>
    );
};

export default DeleteApplicationModal;
