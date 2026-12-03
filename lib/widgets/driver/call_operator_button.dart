// Emergency calls section
import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../config/theme_config.dart';
import '../../models/driver_dashboard.dart';

typedef PhoneLauncher = Future<bool> Function(Uri uri);

const String noOperatorPhoneMessage = 'Your operator has no phone number';

/// Emergency hotline entry
class EmergencyHotline {
  /// Create emergency hotline
  const EmergencyHotline({required this.number, required this.label, required this.detail});

  final String number;
  final String label;
  final String detail;
}

// Cebu emergency hotlines
const List<EmergencyHotline> emergencyHotlines = [
  EmergencyHotline(number: '0322666317', label: 'Cebu City Emergency (CDRRMO)', detail: '(032) 266 6317'),
  EmergencyHotline(number: '09325377770', label: 'Cebu City Emergency (mobile)', detail: '0932 537 7770'),
  EmergencyHotline(number: '09178399896', label: 'Cebu City Emergency (mobile 2)', detail: '0917 839 9896'),
];

/// Dial phone number
Future<bool> _dialPhone(Uri uri) => launchUrl(uri);

/// Tel link URI
Uri operatorTelUri(String phone) => Uri(scheme: 'tel', path: phone.replaceAll(RegExp(r'[^0-9+]'), ''));

/// Emergency calls section
class CallOperatorButton extends StatelessWidget {
  /// Create emergency calls
  const CallOperatorButton({super.key, required this.operator, this.launcher});

  final DriverOperator? operator;

  final PhoneLauncher? launcher;

  /// Dial one number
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
    return Container(
      key: const Key('emergencyCalls'),
      padding: const EdgeInsets.all(AppSpacing.sm),
      decoration: BoxDecoration(
        color: AppColors.error.withValues(alpha: 0.06),
        borderRadius: BorderRadius.circular(10),
        border: Border.all(color: AppColors.error.withValues(alpha: 0.4)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          const Row(
            children: [
              Icon(Icons.emergency_outlined, color: AppColors.error),
              SizedBox(width: 8),
              Text(
                'Emergency calls',
                style: TextStyle(fontSize: 17, fontWeight: FontWeight.w700, color: AppColors.error),
              ),
            ],
          ),
          const SizedBox(height: AppSpacing.xs),
          _CallButton(
            buttonKey: const Key('callOperator'),
            icon: Icons.phone_in_talk_outlined,
            title: 'Call operator',
            subtitle: hasPhone ? '${operator?.companyName ?? 'Your operator'} · $phone' : 'Not available',
            onPressed: hasPhone ? () => _call(context, phone) : null,
          ),
          if (!hasPhone)
            const Padding(
              padding: EdgeInsets.only(top: 2, bottom: 4),
              child: Text(
                noOperatorPhoneMessage,
                key: Key('callOperatorHint'),
                textAlign: TextAlign.center,
                style: TextStyle(fontSize: 12, color: AppColors.textSecondary),
              ),
            ),
          for (final hotline in emergencyHotlines) ...[
            const SizedBox(height: AppSpacing.xs),
            _CallButton(
              buttonKey: Key('callHotline_${hotline.number}'),
              icon: Icons.local_phone,
              title: hotline.label,
              subtitle: hotline.detail,
              onPressed: () => _call(context, hotline.number),
            ),
          ],
        ],
      ),
    );
  }
}

/// Large red call button
class _CallButton extends StatelessWidget {
  /// Create call button
  const _CallButton({this.buttonKey, required this.icon, required this.title, required this.subtitle, this.onPressed});

  final Key? buttonKey;

  final IconData icon;
  final String title;
  final String subtitle;
  final VoidCallback? onPressed;

  /// Build the widget
  @override
  Widget build(BuildContext context) {
    return FilledButton(
      key: buttonKey,
      onPressed: onPressed,
      style: FilledButton.styleFrom(
        backgroundColor: AppColors.error,
        foregroundColor: Colors.white,
        disabledBackgroundColor: AppColors.navInactive.withValues(alpha: 0.35),
        minimumSize: const Size.fromHeight(60),
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
      ),
      child: Row(
        children: [
          Icon(icon, size: 26),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(title, style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w700)),
                Text(subtitle, style: const TextStyle(fontSize: 12.5, fontWeight: FontWeight.w400)),
              ],
            ),
          ),
        ],
      ),
    );
  }
}
