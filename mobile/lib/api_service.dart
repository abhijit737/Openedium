import 'dart:convert';
import 'dart:io';
import 'package:http/http.dart' as http;

class ApiService {
  static String get baseUrl {
    const envUrl = String.fromEnvironment('API_BASE_URL');
    if (envUrl.isNotEmpty) return envUrl;
    if (Platform.isAndroid) return 'http://10.0.2.2:3456';
    return 'http://localhost:3456';
  }

  static Future<List<dynamic>> fetchArticles({
    String source = 'all',
    String tag = 'All',
    String query = '',
  }) async {
    final params = <String, String>{'limit': '50', 'offset': '0'};
    if (source != 'all') params['source'] = source;
    if (tag != 'All') params['tag'] = tag;
    if (query.trim().isNotEmpty) params['q'] = query.trim();

    final uri = Uri.parse('$baseUrl/api/articles').replace(queryParameters: params);
    final res = await http.get(uri);
    if (res.statusCode != 200) throw Exception('Failed to load articles');
    return jsonDecode(res.body) as List<dynamic>;
  }

  static Future<Map<String, dynamic>> fetchArticle(String id) async {
    final res = await http.get(Uri.parse('$baseUrl/api/articles/$id'));
    if (res.statusCode != 200) throw Exception('Article not found');
    return jsonDecode(res.body) as Map<String, dynamic>;
  }

  static Future<int> clapArticle(String id) async {
    final res = await http.post(Uri.parse('$baseUrl/api/articles/$id/clap'));
    if (res.statusCode != 200) throw Exception('Failed to clap');
    return (jsonDecode(res.body)['claps'] as num).toInt();
  }

  static Future<Map<String, dynamic>> publishArticle({
    required String title,
    required String subtitle,
    required String author,
    required String authorEmail,
    required String postType,
    required String tags,
    required String markdown,
  }) async {
    final res = await http.post(
      Uri.parse('$baseUrl/api/articles'),
      headers: {'Content-Type': 'application/json'},
      body: jsonEncode({
        'title': title,
        'subtitle': subtitle,
        'author': author,
        'authorEmail': authorEmail,
        'postType': postType,
        'tags': tags,
        'markdown': markdown,
      }),
    );
    if (res.statusCode != 201) throw Exception('Failed to publish');
    return jsonDecode(res.body) as Map<String, dynamic>;
  }

  static Future<Map<String, dynamic>> importMediumRss(String feedInput) async {
    final res = await http.post(
      Uri.parse('$baseUrl/api/medium-rss'),
      headers: {'Content-Type': 'application/json'},
      body: jsonEncode({'feedInput': feedInput}),
    );
    return jsonDecode(res.body) as Map<String, dynamic>;
  }

  static Future<Map<String, dynamic>> openMediumLink(String url) async {
    final res = await http.post(
      Uri.parse('$baseUrl/api/medium-link'),
      headers: {'Content-Type': 'application/json'},
      body: jsonEncode({'url': url}),
    );
    return jsonDecode(res.body) as Map<String, dynamic>;
  }

  static Future<void> recordVisit({
    required String sessionId,
    String nation = '',
    String gender = '',
    String profession = '',
    bool skipped = false,
  }) async {
    try {
      await http.post(
        Uri.parse('$baseUrl/api/visits'),
        headers: {'Content-Type': 'application/json'},
        body: jsonEncode({
          'sessionId': sessionId,
          'nation': nation,
          'gender': gender,
          'profession': profession,
          'skipped': skipped,
        }),
      );
    } catch (_) {}
  }

  static Future<String> adminLogin(String password) async {
    final res = await http.post(
      Uri.parse('$baseUrl/api/admin/login'),
      headers: {'Content-Type': 'application/json'},
      body: jsonEncode({'password': password}),
    );
    if (res.statusCode != 200) throw Exception('Invalid passcode');
    return jsonDecode(res.body)['token'] as String;
  }

  static Future<void> togglePin(String id, String token) async {
    await http.post(
      Uri.parse('$baseUrl/api/articles/$id/pin'),
      headers: {'x-admin-token': token},
    );
  }

  static Future<void> deleteArticle(String id, String token) async {
    await http.delete(
      Uri.parse('$baseUrl/api/articles/$id'),
      headers: {'x-admin-token': token},
    );
  }

  static Future<Map<String, dynamic>> fetchAdminStats(String token) async {
    final res = await http.get(
      Uri.parse('$baseUrl/api/admin/stats'),
      headers: {'x-admin-token': token},
    );
    if (res.statusCode != 200) throw Exception('Unauthorized');
    return jsonDecode(res.body) as Map<String, dynamic>;
  }

  static Future<void> recordSupporter({
    required String name,
    required int amount,
    required String currency,
    required String method,
    required String message,
  }) async {
    await http.post(
      Uri.parse('$baseUrl/api/supporters'),
      headers: {'Content-Type': 'application/json'},
      body: jsonEncode({
        'name': name,
        'amount': amount,
        'currency': currency,
        'method': method,
        'message': message,
      }),
    );
  }
}
