// Call operator button
import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../config/theme_config.dart';
import '../../models/driver_dashboard.dart';

typedef PhoneLauncher = Future<bool> Function(Uri uri);

const String noOperatorPhoneMessage = 'Your operator has no phone number';

/// Dial phone number
Future<bool> _dialPhone(Uri uri) => launchUrl(uri);

/// Tel link URI
Uri operatorTelUri(String phone) => Uri(scheme: 'tel', path: phone.replaceAll(RegExp(r'[^0-9+]'), ''));

/// Call operator button
class CallOperatorButton extends StatelessWidget {
  /// Create call operator button
  const CallOperatorButton({super.key, required this.operator, this.launcher});

  final DriverOperator? operator;

  final PhoneLauncher? launcher;

  /// Call the operator
  Future<void> _call(BuildContext context, String phone) async {
    final messenger = ScaffoldMessenger.of(context);
    var opened = false;
    try {
      opened = await (launcher ?? _dialPhone)(operatorTelUri(phone));
    } catch (_) {}
    if (!opened) {
      messenger.showSnackBar(SnackBar(content: Text("Couldn't open the phone app. Call $phone.")));
    }
  }

  /// Build the widget
  @override
  Widget build(BuildContext context) {
    final phone = operator?.phone?.trim() ?? '';
    final hasPhone = phone.isNotEmpty;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        OutlinedButton.icon(
          key: const Key('callOperator'),
          onPressed: hasPhone ? () => _call(context, phone) : null,
          icon: const Icon(Icons.phone_in_talk_outlined),
          label: Text(hasPhone ? 'Call operator' : 'Call operator (no number)'),
          style: OutlinedButton.styleFrom(
            foregroundColor: AppColors.error,
            side: BorderSide(color: hasPhone ? AppColors.error : AppColors.navInactive),
            padding: const EdgeInsets.symmetric(vertical: 14),
            textStyle: const TextStyle(fontSize: 16, fontWeight: FontWeight.w600),
          ),
        ),
        const SizedBox(height: 4),
        Text(
          hasPhone ? 'Calls ${operator?.companyName ?? 'your operator'} at $phone' : noOperatorPhoneMessage,
          key: const Key('callOperatorHint'),
          textAlign: TextAlign.center,
          style: const TextStyle(fontSize: 12, color: AppColors.textSecondary),
        ),
      ],
    );
  }
}
