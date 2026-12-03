// Verify OTP screen
import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import '../../config/theme_config.dart';
import '../../constants/app_icons.dart';
import '../../widgets/auth/auth_header_banner.dart';
import '../../widgets/auth/auth_text_field.dart';
import '../../widgets/loading_overlay.dart';
import 'package:dio/dio.dart';
import '../../widgets/error_banner.dart';
import '../../services/api_error.dart';

/// Verify OTP screen
class VerifyOtpScreen extends StatefulWidget {
  /// Create verify OTP
  const VerifyOtpScreen({
    super.key,
    required this.email,
    this.onVerifyOtp,
    this.onBack,
    this.title = 'FORGOT\nPASSWORD',
    this.heading = 'Enter OTP',
    this.buttonLabel = 'Verify OTP',
    this.notice,
    this.onResend,
  });

  final String email;

  final String title;

  final String heading;

  final String buttonLabel;

  final String? notice;

  final Future<String> Function()? onResend;

  final Future<void> Function(String otp)? onVerifyOtp;
  final VoidCallback? onBack;

  /// Create widget state
  @override
  State<VerifyOtpScreen> createState() => _VerifyOtpScreenState();
}

/// Verify OTP state
class _VerifyOtpScreenState extends State<VerifyOtpScreen> {
  final _formKey = GlobalKey<FormState>();
  final _otp = TextEditingController();
  bool _isLoading = false;
  bool _resendWaiting = false;
  String? _errorMessage;
  late String? _notice = widget.notice;
  Timer? _resendTimer;

  /// Handle resend
  Future<void> _handleResend() async {
    final resend = widget.onResend;
    if (resend == null || _resendWaiting) return;
    setState(() {
      _resendWaiting = true;
      _errorMessage = null;
    });
    try {
      final message = await resend();
      if (mounted) setState(() => _notice = message);
    } catch (e) {
      if (mounted) setState(() => _errorMessage = apiErrorMessage(e));
    }
    _resendTimer?.cancel();
    _resendTimer = Timer(const Duration(seconds: 60), () {
      if (mounted) setState(() => _resendWaiting = false);
    });
  }

  /// Clean up resources
  @override
  void dispose() {
    _resendTimer?.cancel();
    _otp.dispose();
    super.dispose();
  }

  /// Handle verify
  Future<void> _handleVerify() async {
    if (!_formKey.currentState!.validate()) return;
    setState(() {
      _isLoading = true;
      _errorMessage = null;
    });

    try {
      await widget.onVerifyOtp?.call(_otp.text.trim());
    } catch (e) {
      if (mounted) {
        setState(
          () => _errorMessage = e is DioException && e.response?.statusCode == 429
              ? apiErrorMessage(e)
              : 'Incorrect or expired code. Try again.',
        );
      }
    } finally {
      if (mounted) setState(() => _isLoading = false);
    }
  }

  /// Build the widget
  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppColors.backgroundIceBlue,
      body: LoadingOverlay(
        isLoading: _isLoading,
        child: SingleChildScrollView(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              AuthHeaderBanner(
                title: widget.title,
                onBack: widget.onBack,
                big: true,
              ),
              Padding(
                padding: const EdgeInsets.all(AppSpacing.md),
                child: Form(
                  key: _formKey,
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      const SizedBox(height: AppSpacing.sm),
                      const Center(
                        child: Icon(
                          AppIcons.otpEnvelope,
                          color: AppColors.secondary,
                          size: 72,
                        ),
                      ),
                      const SizedBox(height: AppSpacing.sm),
                      Text(
                        widget.heading,
                        textAlign: TextAlign.center,
                        style: const TextStyle(
                          fontSize: 20,
                          fontWeight: FontWeight.w700,
                          color: AppColors.textPrimary,
                        ),
                      ),
                      const SizedBox(height: 8),
                      RichText(
                        textAlign: TextAlign.center,
                        text: TextSpan(
                          style: const TextStyle(
                            color: AppColors.textSecondary,
                            fontSize: 14,
                          ),
                          children: [
                            const TextSpan(text: 'We sent a 6-digit code to\n'),
                            TextSpan(
                              text: widget.email,
                              style: const TextStyle(
                                fontWeight: FontWeight.w700,
                                color: AppColors.textPrimary,
                              ),
                            ),
                          ],
                        ),
                      ),
                      if (_notice != null && _notice!.isNotEmpty) ...[
                        const SizedBox(height: AppSpacing.sm),
                        Text(
                          _notice!,
                          key: const Key('otpNotice'),
                          textAlign: TextAlign.center,
                          style: const TextStyle(color: AppColors.textSecondary, fontSize: 13),
                        ),
                      ],
                      const SizedBox(height: AppSpacing.md),
                      if (_errorMessage != null) ...[
                        ErrorBanner(message: _errorMessage!),
                        const SizedBox(height: AppSpacing.sm),
                      ],
                      AuthTextField(
                        label: 'OTP Code',
                        hint: 'Enter 6-digit code',
                        controller: _otp,
                        pill: true,
                        maxLength: 6,
                        keyboardType: TextInputType.number,
                        inputFormatters: [
                          FilteringTextInputFormatter.digitsOnly,
                        ],
                        validator: (v) => (v == null || v.trim().length != 6)
                            ? 'Enter the 6-digit code'
                            : null,
                      ),
                      const SizedBox(height: AppSpacing.xs),
                      ElevatedButton(
                        onPressed: _handleVerify,
                        child: Text(widget.buttonLabel),
                      ),
                      if (widget.onResend != null) ...[
                        const SizedBox(height: AppSpacing.xs),
                        TextButton(
                          key: const Key('resendCode'),
                          onPressed: _resendWaiting ? null : _handleResend,
                          child: Text(_resendWaiting ? 'Code sent. You can resend in a minute.' : 'Resend code'),
                        ),
                      ],
                    ],
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
