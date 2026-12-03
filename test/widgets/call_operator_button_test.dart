// Emergency calls tests

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:smartcommute_app/models/driver_dashboard.dart';
import 'package:smartcommute_app/widgets/driver/call_operator_button.dart';

Future<List<Uri>> pumpCalls(WidgetTester tester, DriverOperator? operator, {bool opens = true}) async {
  final dialed = <Uri>[];
  await tester.pumpWidget(MaterialApp(
    home: Scaffold(
      body: SingleChildScrollView(
        child: CallOperatorButton(
          operator: operator,
          launcher: (uri) async {
            dialed.add(uri);
            return opens;
          },
        ),
      ),
    ),
  ));
  return dialed;
}

FilledButton button(WidgetTester tester, String key) => tester.widget<FilledButton>(find.byKey(Key(key)));

void main() {
  testWidgets('shows the operator and Cebu CDRRMO numbers', (tester) async {
    await pumpCalls(tester, const DriverOperator(phone: '09171234567'));

    expect(find.text('Emergency calls'), findsOneWidget);
    expect(find.byKey(const Key('callOperator')), findsOneWidget);
    for (final number in ['0322666317', '09325377770', '09178399896']) {
      expect(find.byKey(Key('callHotline_$number')), findsOneWidget);
    }
    expect(find.text('Cebu City Emergency (CDRRMO)'), findsOneWidget);
    expect(find.text('(032) 266 6317'), findsOneWidget);
    expect(find.text('Cebu City Emergency (mobile)'), findsOneWidget);
    expect(find.text('0932 537 7770'), findsOneWidget);
    expect(find.text('Cebu City Emergency (mobile 2)'), findsOneWidget);
    expect(find.text('0917 839 9896'), findsOneWidget);
    expect(find.textContaining('911'), findsNothing);
    expect(emergencyHotlines, hasLength(3));
  });

  testWidgets('dials the operator with a tel link', (tester) async {
    final dialed = await pumpCalls(tester, const DriverOperator(companyName: 'Cebu Transit Co', phone: '0917 123 4567'));

    await tester.tap(find.byKey(const Key('callOperator')));
    await tester.pump();

    expect(dialed.single.toString(), 'tel:09171234567');
  });

  testWidgets('operator call is disabled without a number but hotlines still work', (tester) async {
    final dialed = await pumpCalls(tester, const DriverOperator(companyName: 'Cebu Transit Co'));

    expect(button(tester, 'callOperator').onPressed, isNull);
    expect(find.text(noOperatorPhoneMessage), findsOneWidget);
    for (final h in emergencyHotlines) {
      expect(button(tester, 'callHotline_${h.number}').onPressed, isNotNull);
      await tester.ensureVisible(find.byKey(Key('callHotline_${h.number}')));
      await tester.tap(find.byKey(Key('callHotline_${h.number}')));
      await tester.pump();
    }

    expect(dialed.map((u) => u.toString()), ['tel:0322666317', 'tel:09325377770', 'tel:09178399896']);
  });

  testWidgets('says so when no phone app opens', (tester) async {
    await pumpCalls(tester, null, opens: false);

    await tester.tap(find.byKey(const Key('callHotline_0322666317')));
    await tester.pump();

    expect(find.text("Couldn't open the phone app. Call 0322666317."), findsOneWidget);
  });
}
