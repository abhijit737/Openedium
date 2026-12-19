import 'dart:async';
import 'dart:io';
import 'package:flutter/material.dart';
import 'package:flutter_widget_from_html_core/flutter_widget_from_html_core.dart';
import 'package:in_app_purchase/in_app_purchase.dart';
import 'package:url_launcher/url_launcher.dart';
import 'api_service.dart';

void main() {
  runApp(const OpenReadMobileApp());
}

class OpenReadMobileApp extends StatelessWidget {
  const OpenReadMobileApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'Openedium Mobile',
      debugShowCheckedModeBanner: false,
      theme: ThemeData(
        colorScheme: ColorScheme.fromSeed(seedColor: const Color(0xFF1A8917)),
        scaffoldBackgroundColor: const Color(0xFFFAF9F6),
        useMaterial3: true,
      ),
      home: const FeedScreen(),
    );
  }
}

class FeedScreen extends StatefulWidget {
  const FeedScreen({super.key});

  @override
  State<FeedScreen> createState() => _FeedScreenState();
}

class _FeedScreenState extends State<FeedScreen> {
  final String _sessionId = 'mob_${DateTime.now().millisecondsSinceEpoch}';
  List<dynamic> _articles = [];
  bool _loading = true;
  String _searchQuery = '';
  String _source = 'all';
  String _adminToken = '';
  String _selectedNation = '';
  bool _surveyShown = false;
  Timer? _surveyTimer;

  @override
  void initState() {
    super.initState();
    _loadArticles();
    ApiService.recordVisit(sessionId: _sessionId, skipped: false);
    _surveyTimer = Timer(const Duration(seconds: 10), () {
      if (mounted && !_surveyShown) {
        _surveyShown = true;
        _showVisitorSurvey();
      }
    });
  }

  @override
  void dispose() {
    _surveyTimer?.cancel();
    super.dispose();
  }

  Future<void> _loadArticles() async {
    setState(() => _loading = true);
    try {
      final list = await ApiService.fetchArticles(
        source: _source,
        query: _searchQuery,
      );
      if (mounted) setState(() => _articles = list);
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Could not reach backend: $e')),
        );
      }
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  void _showVisitorSurvey() {
    String nation = '';
    String customNation = '';
    String gender = '';
    String profession = '';
    String customProfession = '';

    const professions = [
      'Founder',
      'Entrepreneur',
      'Software Developer',
      'Architect',
      'Builder',
      'Consultant',
      'Contractor',
      'Writer',
      'Scientist',
      'Researcher',
      'Other',
    ];

    showDialog(
      context: context,
      barrierDismissible: false,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setModalState) => AlertDialog(
          title: const Text('Quick 10-Second Intro'),
          content: SingleChildScrollView(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisSize: MainAxisSize.min,
              children: [
                const Text('Optional & skippable. Helps us understand our readers.'),
                const SizedBox(height: 12),
                DropdownButtonFormField<String>(
                  decoration: const InputDecoration(labelText: 'Nation / Country'),
                  items: [
                    const DropdownMenuItem(value: '', child: Text('Select country')),
                    ...CoffeeDonationSheet.countryCurrencyMap.keys
                        .map((c) => DropdownMenuItem(value: c, child: Text(c))),
                    const DropdownMenuItem(value: 'Other', child: Text('Other')),
                  ],
                  onChanged: (v) => setModalState(() => nation = v ?? ''),
                ),
                if (nation == 'Other')
                  TextField(
                    decoration: const InputDecoration(labelText: 'Enter country'),
                    onChanged: (v) => customNation = v,
                  ),
                const SizedBox(height: 12),
                const Text('Gender', style: TextStyle(fontWeight: FontWeight.w600)),
                Wrap(
                  spacing: 8,
                  children: ['Male', 'Female', 'Other'].map((g) {
                    return ChoiceChip(
                      label: Text(g),
                      selected: gender == g,
                      onSelected: (sel) => setModalState(() => gender = sel ? g : ''),
                    );
                  }).toList(),
                ),
                const SizedBox(height: 12),
                const Text('Profession', style: TextStyle(fontWeight: FontWeight.w600)),
                Wrap(
                  spacing: 6,
                  children: professions.map((p) {
                    return ChoiceChip(
                      label: Text(p),
                      selected: profession == p,
                      onSelected: (sel) => setModalState(() => profession = sel ? p : ''),
                    );
                  }).toList(),
                ),
                if (profession == 'Other')
                  TextField(
                    decoration: const InputDecoration(labelText: 'Enter profession'),
                    onChanged: (v) => customProfession = v,
                  ),
              ],
            ),
          ),
          actions: [
            TextButton(
              onPressed: () {
                ApiService.recordVisit(sessionId: _sessionId, skipped: true);
                Navigator.pop(ctx);
              },
              child: const Text('Skip'),
            ),
            FilledButton(
              onPressed: () {
                final chosenNation = nation == 'Other' ? customNation : nation;
                setState(() => _selectedNation = chosenNation);
                ApiService.recordVisit(
                  sessionId: _sessionId,
                  nation: chosenNation,
                  gender: gender,
                  profession: profession == 'Other' ? customProfession : profession,
                  skipped: false,
                );
                Navigator.pop(ctx);
              },
              child: const Text('Submit'),
            ),
          ],
        ),
      ),
    );
  }

  void _openCoffeeSheet() {
    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      builder: (_) => CoffeeDonationSheet(nation: _selectedNation),
    );
  }

  void _openWriteDialog() {
    final titleCtrl = TextEditingController();
    final authorCtrl = TextEditingController();
    final emailCtrl = TextEditingController();
    final mdCtrl = TextEditingController();
    String postType = 'Technology';

    showDialog(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDlgState) => AlertDialog(
          title: const Text('Publish Open-Access Article'),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                TextField(controller: titleCtrl, decoration: const InputDecoration(labelText: 'Title *')),
                TextField(controller: authorCtrl, decoration: const InputDecoration(labelText: 'Author Name *')),
                TextField(
                  controller: emailCtrl,
                  keyboardType: TextInputType.emailAddress,
                  decoration: const InputDecoration(labelText: 'Author Email (Admin Only) *'),
                ),
                DropdownButtonFormField<String>(
                  initialValue: postType,
                  decoration: const InputDecoration(labelText: 'Post Type *'),
                  items: const ['Technology', 'Programming', 'Life', 'Society', 'Culture', 'Business']
                      .map((t) => DropdownMenuItem(value: t, child: Text(t)))
                      .toList(),
                  onChanged: (v) => setDlgState(() => postType = v ?? 'Technology'),
                ),
                TextField(
                  controller: mdCtrl,
                  maxLines: 6,
                  decoration: const InputDecoration(labelText: 'Markdown Content *'),
                ),
              ],
            ),
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
            FilledButton(
              onPressed: () async {
                if (titleCtrl.text.trim().isEmpty ||
                    authorCtrl.text.trim().isEmpty ||
                    emailCtrl.text.trim().isEmpty ||
                    mdCtrl.text.trim().isEmpty) {
                  return;
                }
                await ApiService.publishArticle(
                  title: titleCtrl.text,
                  subtitle: '',
                  author: authorCtrl.text,
                  authorEmail: emailCtrl.text,
                  postType: postType,
                  tags: postType,
                  markdown: mdCtrl.text,
                );
                if (ctx.mounted) Navigator.pop(ctx);
                _loadArticles();
              },
              child: const Text('Publish'),
            ),
          ],
        ),
      ),
    );
  }

  void _openAdminDialog() {
    if (_adminToken.isNotEmpty) {
      _showStatsDialog();
      return;
    }
    final passCtrl = TextEditingController();
    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Superuser Login'),
        content: TextField(
          controller: passCtrl,
          obscureText: true,
          decoration: const InputDecoration(labelText: 'Passcode (default: admin123)'),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
          FilledButton(
            onPressed: () async {
              try {
                final tok = await ApiService.adminLogin(passCtrl.text);
                setState(() => _adminToken = tok);
                if (ctx.mounted) Navigator.pop(ctx);
              } catch (_) {
                if (ctx.mounted) {
                  ScaffoldMessenger.of(ctx).showSnackBar(
                    const SnackBar(content: Text('Invalid passcode')),
                  );
                }
              }
            },
            child: const Text('Sign In'),
          ),
        ],
      ),
    );
  }

  Future<void> _showStatsDialog() async {
    final stats = await ApiService.fetchAdminStats(_adminToken);
    final summary = stats['summary'] as Map<String, dynamic>;
    if (!mounted) return;
    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Superuser Statistics'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text('Total Visits: ${summary['totalVisits']}'),
            Text('Answered Surveys: ${summary['answeredSurveys']}'),
            Text('Skipped Surveys: ${summary['skippedSurveys']}'),
            Text('Total Articles: ${summary['totalArticles']}'),
            Text('Kept / Featured: ${summary['pinnedArticles']}'),
            Text('Total Claps: ${summary['totalClaps']}'),
          ],
        ),
        actions: [
          TextButton(
            onPressed: () {
              setState(() => _adminToken = '');
              Navigator.pop(ctx);
            },
            child: const Text('Logout'),
          ),
          FilledButton(onPressed: () => Navigator.pop(ctx), child: const Text('Close')),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('Openedium'),
        actions: [
          IconButton(
            icon: const Icon(Icons.coffee),
            tooltip: 'Buy Me a Coffee',
            onPressed: _openCoffeeSheet,
          ),
          IconButton(
            icon: Icon(_adminToken.isEmpty ? Icons.admin_panel_settings_outlined : Icons.bar_chart),
            tooltip: _adminToken.isEmpty ? 'Superuser' : 'Stats',
            onPressed: _openAdminDialog,
          ),
        ],
      ),
      floatingActionButton: FloatingActionButton.extended(
        onPressed: _openWriteDialog,
        icon: const Icon(Icons.edit),
        label: const Text('Write'),
      ),
      body: Column(
        children: [
          Padding(
            padding: const EdgeInsets.all(12),
            child: TextField(
              decoration: const InputDecoration(
                hintText: 'Search articles, authors, tags...',
                prefixIcon: Icon(Icons.search),
                border: OutlineInputBorder(borderRadius: BorderRadius.all(Radius.circular(30))),
              ),
              onChanged: (v) {
                _searchQuery = v;
                _loadArticles();
              },
            ),
          ),
          SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            padding: const EdgeInsets.symmetric(horizontal: 12),
            child: Row(
              children: [
                ChoiceChip(
                  label: const Text('All'),
                  selected: _source == 'all',
                  onSelected: (_) {
                    _source = 'all';
                    _loadArticles();
                  },
                ),
                const SizedBox(width: 8),
                ChoiceChip(
                  label: const Text('Community'),
                  selected: _source == 'community',
                  onSelected: (_) {
                    _source = 'community';
                    _loadArticles();
                  },
                ),
              ],
            ),
          ),
          Expanded(
            child: _loading
                ? const Center(child: CircularProgressIndicator())
                : RefreshIndicator(
                    onRefresh: _loadArticles,
                    child: ListView.builder(
                      padding: const EdgeInsets.all(12),
                      itemCount: _articles.length,
                      itemBuilder: (ctx, i) {
                        final a = _articles[i] as Map<String, dynamic>;
                        return Card(
                          margin: const EdgeInsets.only(bottom: 12),
                          child: ListTile(
                            title: Text(a['title'] ?? '', style: const TextStyle(fontWeight: FontWeight.bold)),
                            subtitle: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                if ((a['subtitle'] ?? '').toString().isNotEmpty)
                                  Text(a['subtitle'], maxLines: 2, overflow: TextOverflow.ellipsis),
                                const SizedBox(height: 6),
                                Text('${a['author']} · ${a['readingTime']} min · 👏 ${a['claps']}'),
                                if (_adminToken.isNotEmpty)
                                  Row(
                                    children: [
                                      TextButton(
                                        onPressed: () async {
                                          await ApiService.togglePin(a['id'], _adminToken);
                                          _loadArticles();
                                        },
                                        child: Text(a['pinned'] == true ? '★ Kept' : '☆ Keep'),
                                      ),
                                      TextButton(
                                        onPressed: () async {
                                          await ApiService.deleteArticle(a['id'], _adminToken);
                                          _loadArticles();
                                        },
                                        child: const Text('Remove', style: TextStyle(color: Colors.red)),
                                      ),
                                    ],
                                  ),
                              ],
                            ),
                            onTap: () => Navigator.push(
                              context,
                              MaterialPageRoute(
                                builder: (_) => ReaderScreen(articleId: a['id']),
                              ),
                            ),
                          ),
                        );
                      },
                    ),
                  ),
          ),
        ],
      ),
    );
  }
}

class ReaderScreen extends StatefulWidget {
  final String articleId;
  const ReaderScreen({super.key, required this.articleId});

  @override
  State<ReaderScreen> createState() => _ReaderScreenState();
}

class _ReaderScreenState extends State<ReaderScreen> {
  Map<String, dynamic>? _article;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    final data = await ApiService.fetchArticle(widget.articleId);
    if (mounted) setState(() => _article = data);
  }

  @override
  Widget build(BuildContext context) {
    final a = _article;
    return Scaffold(
      appBar: AppBar(
        title: Text(a?['title'] ?? 'Reading...'),
        actions: [
          if (a != null)
            TextButton.icon(
              icon: const Icon(Icons.thumb_up_alt_outlined),
              label: Text('${a['claps'] ?? 0}'),
              onPressed: () async {
                final claps = await ApiService.clapArticle(widget.articleId);
                setState(() => _article?['claps'] = claps);
              },
            ),
        ],
      ),
      body: a == null
          ? const Center(child: CircularProgressIndicator())
          : SingleChildScrollView(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(a['title'] ?? '', style: Theme.of(context).textTheme.headlineSmall),
                  const SizedBox(height: 6),
                  Text('By ${a['author']} · ${a['readingTime']} min read'),
                  const Divider(height: 24),
                  HtmlWidget(a['contentHtml'] ?? ''),
                ],
              ),
            ),
    );
  }
}

/// Platform-compliant Buy Me a Coffee Sheet:
/// - iOS (App Store Guideline 3.1.1): Uses ONLY Apple Consumable In-App Purchase (no external Razorpay/UPI links).
/// - Android: Uses Internet Banking (Razorpay.me) as default + PhonePe UPI QR Code.
class CoffeeDonationSheet extends StatefulWidget {
  final String nation;
  const CoffeeDonationSheet({super.key, this.nation = ''});

  static const Map<String, String> countryCurrencyMap = {
    'Australia': 'AUD',
    'Bangladesh': 'BDT',
    'Brazil': 'BRL',
    'Canada': 'CAD',
    'China': 'CNY',
    'Egypt': 'EGP',
    'France': 'EUR',
    'Germany': 'EUR',
    'India': 'INR',
    'Indonesia': 'IDR',
    'Italy': 'EUR',
    'Japan': 'JPY',
    'Kenya': 'KES',
    'Malaysia': 'MYR',
    'Mexico': 'MXN',
    'Nepal': 'NPR',
    'Netherlands': 'EUR',
    'New Zealand': 'NZD',
    'Nigeria': 'NGN',
    'Norway': 'NOK',
    'Pakistan': 'PKR',
    'Philippines': 'PHP',
    'Poland': 'PLN',
    'Russia': 'RUB',
    'Saudi Arabia': 'SAR',
    'Singapore': 'SGD',
    'South Africa': 'ZAR',
    'South Korea': 'KRW',
    'Spain': 'EUR',
    'Sri Lanka': 'LKR',
    'Sweden': 'SEK',
    'Switzerland': 'CHF',
    'Thailand': 'THB',
    'Turkey': 'TRY',
    'United Arab Emirates': 'AED',
    'United Kingdom': 'GBP',
    'United States': 'USD',
  };

  static const Map<String, String> currencySymbols = {
    'USD': '\$',
    'INR': '₹',
    'GBP': '£',
    'EUR': '€',
    'CAD': 'C\$',
    'AUD': 'A\$',
    'SGD': 'S\$',
    'AED': 'AED ',
    'SAR': 'SAR ',
    'JPY': '¥',
    'CNY': '¥',
    'CHF': 'CHF ',
    'BRL': 'R\$',
    'ZAR': 'R',
    'NZD': 'NZ\$',
    'SEK': 'kr ',
    'NOK': 'kr ',
    'MXN': 'MX\$',
    'KRW': '₩',
    'IDR': 'Rp ',
    'MYR': 'RM ',
    'THB': '฿',
    'PHP': '₱',
    'PKR': 'Rs ',
    'BDT': '৳',
    'LKR': 'Rs ',
    'NPR': 'Rs ',
    'NGN': '₦',
    'KES': 'KSh ',
    'EGP': 'E£',
    'TRY': '₺',
    'PLN': 'zł ',
    'RUB': '₽',
  };

  @override
  State<CoffeeDonationSheet> createState() => _CoffeeDonationSheetState();
}

class _CoffeeDonationSheetState extends State<CoffeeDonationSheet> {
  String _currency = 'USD';
  int _amount = 1;
  int _tabIndex = 0; // 0 = Internet Banking (default), 1 = UPI QR

  // iOS Consumable In-App Purchase state (App Store Guideline 3.1.1 compliant)
  final InAppPurchase _iap = InAppPurchase.instance;
  bool _iapAvailable = false;
  List<ProductDetails> _iosProducts = [];
  StreamSubscription<List<PurchaseDetails>>? _purchaseSub;

  static const Set<String> _iosTipIds = {'coffee_tier_1', 'coffee_tier_5', 'coffee_tier_10'};

  @override
  void initState() {
    super.initState();
    final key = widget.nation.trim();
    _currency = CoffeeDonationSheet.countryCurrencyMap[key] ?? 'USD';
    if (Platform.isIOS) {
      _initIosIap();
    }
  }

  Future<void> _initIosIap() async {
    final available = await _iap.isAvailable();
    if (!available) return;
    _purchaseSub = _iap.purchaseStream.listen((purchases) async {
      for (final p in purchases) {
        if (p.status == PurchaseStatus.purchased) {
          await ApiService.recordSupporter(
            name: 'iOS Reader',
            amount: 1,
            currency: 'USD',
            method: 'Apple IAP',
            message: '',
          );
          if (p.pendingCompletePurchase) {
            await _iap.completePurchase(p);
          }
          if (mounted) {
            ScaffoldMessenger.of(context).showSnackBar(
              const SnackBar(content: Text('Thank you for your support!')),
            );
            Navigator.pop(context);
          }
        }
      }
    });
    final resp = await _iap.queryProductDetails(_iosTipIds);
    if (mounted) {
      setState(() {
        _iapAvailable = true;
        _iosProducts = resp.productDetails;
      });
    }
  }

  @override
  void dispose() {
    _purchaseSub?.cancel();
    super.dispose();
  }

  String get _symbol => CoffeeDonationSheet.currencySymbols[_currency] ?? '\$';

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: EdgeInsets.fromLTRB(20, 20, 20, MediaQuery.of(context).viewInsets.bottom + 24),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Text('☕ Buy Me a Coffee', style: TextStyle(fontSize: 20, fontWeight: FontWeight.bold)),
          const SizedBox(height: 6),
          const Text('This service is 100% free and ad-free. To support keeping it running, please donate via Buy Me a Coffee.'),
          const SizedBox(height: 16),
          if (Platform.isIOS) _buildIosCompliantSection() else _buildAndroidSection(),
        ],
      ),
    );
  }

  Widget _buildIosCompliantSection() {
    if (!_iapAvailable || _iosProducts.isEmpty) {
      return const Text(
        'In-App Tip Jar (Apple Consumable IAP) is ready for your App Store Connect product IDs: coffee_tier_1, coffee_tier_5, coffee_tier_10.',
      );
    }
    return Wrap(
      spacing: 10,
      children: _iosProducts.map((prod) {
        return FilledButton(
          onPressed: () {
            _iap.buyConsumable(purchaseParam: PurchaseParam(productDetails: prod));
          },
          child: Text('${prod.title} (${prod.price})'),
        );
      }).toList(),
    );
  }

  Widget _buildAndroidSection() {
    final presets = _currency == 'INR' ? [1, 49, 99, 199] : [1, 5, 10, 25];
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          children: [
            DropdownButton<String>(
              value: _currency,
              items: CoffeeDonationSheet.currencySymbols.entries
                  .map((e) => DropdownMenuItem(value: e.key, child: Text('${e.key} (${e.value.trim()})')))
                  .toList(),
              onChanged: (v) => setState(() {
                _currency = v ?? 'USD';
                _amount = 1;
              }),
            ),
            const SizedBox(width: 10),
            Expanded(
              child: Wrap(
                spacing: 6,
                children: presets.map((amt) {
                  return ChoiceChip(
                    label: Text('$_symbol$amt'),
                    selected: _amount == amt,
                    onSelected: (_) => setState(() => _amount = amt),
                  );
                }).toList(),
              ),
            ),
          ],
        ),
        const SizedBox(height: 12),
        SegmentedButton<int>(
          segments: const [
            ButtonSegment(value: 0, label: Text('Internet Banking')),
            ButtonSegment(value: 1, label: Text('UPI QR Code')),
          ],
          selected: {_tabIndex},
          onSelectionChanged: (s) => setState(() => _tabIndex = s.first),
        ),
        const SizedBox(height: 14),
        if (_tabIndex == 0)
          FilledButton(
            onPressed: () => launchUrl(
              Uri.parse('https://razorpay.me/@abhijit3854'),
              mode: LaunchMode.externalApplication,
            ),
            child: Text('Pay $_symbol$_amount via Internet Banking →'),
          )
        else
          Column(
            children: [
              Image.network('${ApiService.baseUrl}/assets/phonepe-qr.jpg', height: 200),
              const SizedBox(height: 8),
              const Text('Pay to: Abhijit Mahadeo More (PhonePe / UPI)'),
            ],
          ),
      ],
    );
  }
}
