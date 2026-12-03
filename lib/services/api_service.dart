// API service
import 'package:dio/dio.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import '../models/models.dart';
import 'dio_interceptor.dart';

/// Two factor required
class TwoFactorRequired implements Exception {
  /// Create two factor required
  const TwoFactorRequired({required this.email, required this.maskedEmail});

  final String email;

  final String maskedEmail;

  /// Readable text form
  @override
  String toString() => 'Two-factor code required for $maskedEmail';
}

/// Email not verified
class EmailVerificationRequired implements Exception {
  /// Create verification required
  const EmailVerificationRequired({required this.email, required this.maskedEmail, this.message});

  final String email;

  final String maskedEmail;

  final String? message;

  /// Readable text form
  @override
  String toString() => message ?? 'Verify your email first.';
}

/// Register result info
class RegisterResult {
  /// Create register result
  const RegisterResult({required this.emailSent, required this.message});

  final bool emailSent;

  final String message;
}

const String rememberMeKey = 'remember_me';

/// API service
class ApiService {
  final Dio _dio;
  final FlutterSecureStorage _secureStorage;

  /// Create API service
  ApiService({Dio? dio, FlutterSecureStorage? secureStorage})
      : _dio = dio ?? buildDioClient(),
        _secureStorage = secureStorage ?? const FlutterSecureStorage();


  bool _rememberMe = false;

  /// Login data
  Future<TokenResponse> login(String email, String password, {bool rememberMe = false}) async {
    _rememberMe = rememberMe;
    final Response response;
    try {
      response = await _dio.post('/auth/login', data: {
        'email': email.trim(),
        'password': password,
      });
    } on DioException catch (e) {
      final data = e.response?.data;
      if (e.response?.statusCode == 403 && data is Map && data['email_verification_required'] == true) {
        throw EmailVerificationRequired(
          email: data['email'] as String? ?? email.trim(),
          maskedEmail: data['masked_email'] as String? ?? email.trim(),
          message: data['detail'] as String?,
        );
      }
      rethrow;
    }
    return _tokensOrChallenge(response, email.trim());
  }

  /// Verify email code
  Future<void> verifyEmail(String email, String otp) async {
    await _dio.post('/auth/verify-email', data: {'email': email.trim(), 'otp': otp});
  }

  /// Resend verify code
  Future<String> resendVerifyEmail(String email) async {
    final response = await _dio.post('/auth/verify-email/resend', data: {'email': email.trim()});
    final data = response.data;
    return data is Map && data['message'] is String ? data['message'] as String : 'A new code is on its way.';
  }

  /// Tokens or 2FA challenge
  Future<TokenResponse> _tokensOrChallenge(Response response, String email) async {
    final data = response.data as Map<String, dynamic>;
    if (response.statusCode == 202 && data['two_factor_required'] == true) {
      throw TwoFactorRequired(
        email: data['login_email'] as String? ?? email,
        maskedEmail: data['email'] as String? ?? email,
      );
    }
    final tokens = TokenResponse.fromJson(data);
    await _storeTokens(tokens);
    return tokens;
  }

  /// Verify login code
  Future<TokenResponse> verifyLoginCode(String email, String otp) async {
    final response = await _dio.post('/auth/login/verify', data: {
      'email': email,
      'otp': otp,
    });
    final tokens = TokenResponse.fromJson(response.data);
    await _storeTokens(tokens);
    return tokens;
  }

  /// Login with Google
  Future<TokenResponse> loginWithGoogle(String idToken, {bool acceptedTerms = false}) async {
    _rememberMe = true;
    final response = await _dio.post('/auth/google', data: {
      'id_token': idToken,
      if (acceptedTerms) 'accepted_terms': true,
    });
    return _tokensOrChallenge(response, '');
  }

  /// Register data
  Future<RegisterResult> register(UserCreate data) async {
    final response = await _dio.post('/auth/register', data: data.toJson());
    final body = response.data as Map<String, dynamic>;
    return RegisterResult(
      emailSent: body['verification_email_sent'] as bool? ?? true,
      message: body['message'] as String? ?? 'We sent a 6-digit code to your email.',
    );
  }

  /// Continue as guest
  Future<void> continueAsGuest() async {
    await _secureStorage.deleteAll();
  }

  /// Restore saved session
  Future<TokenResponse> restoreSession() async {
    if (await _secureStorage.read(key: rememberMeKey) != '1') {
      await _secureStorage.deleteAll();
      throw Exception('Not remembered: sign in again');
    }
    _rememberMe = true;
    return refreshToken();
  }

  /// Refresh token
  Future<TokenResponse> refreshToken() async {
    final refreshTokenValue = await _secureStorage.read(key: 'refresh_token');
    if (refreshTokenValue == null) {
      throw Exception('No refresh token available — user must log in again');
    }
    final response = await _dio.post('/auth/refresh', data: {
      'refresh_token': refreshTokenValue,
    });
    final tokens = TokenResponse.fromJson(response.data);
    await _storeTokens(tokens);
    return tokens;
  }

  /// Logout data
  Future<void> logout() async {
    try {
      final refresh = await _secureStorage.read(key: 'refresh_token');
      await _dio.post('/auth/logout', data: {if (refresh != null) 'refresh_token': refresh});
    } finally {
      await _secureStorage.deleteAll();
    }
  }

  /// Store tokens
  Future<void> _storeTokens(TokenResponse tokens) async {
    await _secureStorage.write(key: 'access_token', value: tokens.accessToken);
    await _secureStorage.write(key: 'refresh_token', value: tokens.refreshToken);
    await _secureStorage.write(key: rememberMeKey, value: _rememberMe ? '1' : '0');
  }

  /// Send password reset OTP
  Future<void> sendPasswordResetOtp(String email) async {
    await _dio.post('/auth/forgot-password', data: {'email': email});
  }

  /// Verify OTP and reset password
  Future<void> verifyOtpAndResetPassword(
    String email,
    String otp,
    String newPassword,
  ) async {
    await _dio.post('/auth/reset-password', data: {
      'email': email,
      'otp': otp,
      'new_password': newPassword,
    });
  }
}
