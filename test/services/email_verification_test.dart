// Email verification tests

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:smartcommute_app/config/theme_config.dart';
import 'package:smartcommute_app/models/models.dart';
import 'package:smartcommute_app/screens/auth/verify_otp_screen.dart';
import 'package:smartcommute_app/services/api_service.dart';

import '../support/fake_dio.dart';

FakeAdapter backend(Map<String, Object Function()> routes) => FakeAdapter((options) async {
      final answer = routes['${options.method} ${options.path}'];
      if (answer == null) return jsonBody({'detail': 'Not found'}, status: 404);
      final value = answer();
      if (value is (int, Map<String, Object?>)) return jsonBody(value.$2, status: value.$1);
      return jsonBody(value);
    });

void main() {
  test('register sends first and last name and reports the code email', () async {
    final adapter = backend({
      'POST /auth/register': () => {
            'id': 'u1',
            'verification_email_sent': false,
            'message': "We couldn't send the verification email right now. Tap Resend code to try again.",
          },
    });
    final api = ApiService(dio: fakeDio(adapter));

    final result = await api.register(UserCreate(
      email: 'juan@example.com', password: 'secret123', firstName: 'Juan', lastName: 'Dela Cruz', acceptedTerms: true,
    ));

    final body = adapter.requests.single.data as Map;
    expect(body['first_name'], 'Juan');
    expect(body['last_name'], 'Dela Cruz');
    expect(body.containsKey('name'), isFalse);
    expect(result.emailSent, isFalse);
    expect(result.message, contains('Resend code'));
  });

  test('a login blocked for an unverified email becomes EmailVerificationRequired', () async {
    final adapter = backend({
      'POST /auth/login': () => (403, <String, Object?>{
            'detail': 'Verify your email first.',
            'email_verification_required': true,
            'email': 'juan@example.com',
            'masked_email': 'ju**@example.com',
          }),
    });
    final api = ApiService(dio: fakeDio(adapter));

    await expectLater(
      api.login('juan@example.com', 'secret123'),
      throwsA(isA<EmailVerificationRequired>()
          .having((e) => e.email, 'email', 'juan@example.com')
          .having((e) => e.maskedEmail, 'masked', 'ju**@example.com')),
    );
  });

  test('verify and resend call the email endpoints', () async {
    final adapter = backend({
      'POST /auth/verify-email': () => {'message': 'Email verified.'},
      'POST /auth/verify-email/resend': () => {'message': 'We sent a 6-digit code to ju**@example.com.'},
    });
    final api = ApiService(dio: fakeDio(adapter));

    await api.verifyEmail('juan@example.com', '123456');
    final message = await api.resendVerifyEmail('juan@example.com');

    expect((adapter.requests.first.data as Map)['otp'], '123456');
    expect(message, 'We sent a 6-digit code to ju**@example.com.');
  });

  testWidgets('the verify screen resends a code and shows the reply', (tester) async {
    var resent = 0;
    await tester.pumpWidget(MaterialApp(
      theme: AppTheme.lightTheme,
      home: VerifyOtpScreen(
        email: 'juan@example.com',
        heading: 'Verify your email',
        buttonLabel: 'Verify Email',
        onResend: () async {
          resent++;
          return 'A new code is on its way.';
        },
      ),
    ));

    expect(find.text('Verify your email'), findsOneWidget);
    await tester.tap(find.byKey(const Key('resendCode')));
    await tester.pump();

    expect(resent, 1);
    expect(find.text('A new code is on its way.'), findsOneWidget);
    expect(tester.widget<TextButton>(find.byKey(const Key('resendCode'))).onPressed, isNull);
    await tester.pump(const Duration(seconds: 61));
    expect(tester.widget<TextButton>(find.byKey(const Key('resendCode'))).onPressed, isNotNull);
  });
}
