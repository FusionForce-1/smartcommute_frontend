// Call operator button tests

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:smartcommute_app/models/driver_dashboard.dart';
import 'package:smartcommute_app/widgets/driver/call_operator_button.dart';

Future<void> pumpButton(WidgetTester tester, DriverOperator? operator, PhoneLauncher launcher) async {
  await tester.pumpWidget(MaterialApp(
    home: Scaffold(body: CallOperatorButton(operator: operator, launcher: launcher)),
  ));
}

void main() {
  testWidgets('dials the operator with a tel link', (tester) async {
    final dialed = <Uri>[];
    await pumpButton(
      tester,
      const DriverOperator(companyName: 'Cebu Transit Co', phone: '0917 123 4567'),
      (uri) async {
        dialed.add(uri);
        return true;
      },
    );

    await tester.tap(find.byKey(const Key('callOperator')));
    await tester.pump();

    expect(dialed.single.scheme, 'tel');
    expect(dialed.single.path, '09171234567');
  });

  testWidgets('is disabled when the operator has no number', (tester) async {
    await pumpButton(tester, const DriverOperator(companyName: 'Cebu Transit Co'), (_) async => true);

    expect(tester.widget<OutlinedButton>(find.byKey(const Key('callOperator'))).onPressed, isNull);
    expect(find.text(noOperatorPhoneMessage), findsOneWidget);
  });

  testWidgets('says so when no phone app opens', (tester) async {
    await pumpButton(tester, const DriverOperator(phone: '09171234567'), (_) async => false);

    await tester.tap(find.byKey(const Key('callOperator')));
    await tester.pump();

    expect(find.text("Couldn't open the phone app. Call 09171234567."), findsOneWidget);
  });
}
