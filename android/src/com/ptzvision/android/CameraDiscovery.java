package com.ptzvision.android;

import android.content.Context;
import android.net.wifi.WifiManager;
import android.os.SystemClock;
import android.util.Xml;
import java.io.ByteArrayInputStream;
import java.net.DatagramPacket;
import java.net.InetAddress;
import java.net.MulticastSocket;
import java.net.SocketTimeoutException;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;
import org.json.JSONArray;
import org.json.JSONObject;
import org.xmlpull.v1.XmlPullParser;

final class CameraDiscovery {
    private static final String DISCOVERY = "http://schemas.xmlsoap.org/ws/2005/04/discovery";

    static JSONObject scan(Context context) throws Exception {
        java.util.concurrent.ExecutorService workers=java.util.concurrent.Executors.newFixedThreadPool(2);
        java.util.concurrent.Future<java.util.List<ViscaDiscovery.Camera>> udp=workers.submit(()->ViscaDiscovery.scan());
        java.util.concurrent.Future<java.util.List<ViscaDiscovery.Camera>> tcp=workers.submit(()->ViscaDiscovery.scanTcp());
        WifiManager wifi = (WifiManager) context.getApplicationContext().getSystemService(Context.WIFI_SERVICE);
        WifiManager.MulticastLock lock = wifi == null ? null : wifi.createMulticastLock("PTZ Vision");
        if (lock != null) lock.acquire();
        Map<String, JSONObject> found = new LinkedHashMap<>();
        try (MulticastSocket socket = new MulticastSocket()) {
            String id = "urn:uuid:" + UUID.randomUUID();
            String probe = "<s:Envelope xmlns:s=\"http://www.w3.org/2003/05/soap-envelope\" "
                + "xmlns:a=\"http://schemas.xmlsoap.org/ws/2004/08/addressing\" xmlns:d=\"" + DISCOVERY + "\" "
                + "xmlns:dn=\"http://www.onvif.org/ver10/network/wsdl\"><s:Header>"
                + "<a:MessageID>" + id + "</a:MessageID><a:To>urn:schemas-xmlsoap-org:ws:2005:04:discovery</a:To>"
                + "<a:Action>" + DISCOVERY + "/Probe</a:Action></s:Header><s:Body>"
                + "<d:Probe><d:Types>dn:NetworkVideoTransmitter</d:Types></d:Probe></s:Body></s:Envelope>";
            byte[] bytes = probe.getBytes(StandardCharsets.UTF_8);
            socket.setTimeToLive(1);
            socket.send(new DatagramPacket(bytes, bytes.length, InetAddress.getByName("239.255.255.250"), 3702));
            DatagramPacket response = new DatagramPacket(new byte[16384], 16384);
            long deadline = SystemClock.elapsedRealtime() + 3000;
            long remaining;
            while ((remaining = deadline - SystemClock.elapsedRealtime()) > 0 && found.size() < 128) {
                socket.setSoTimeout((int) remaining);
                response.setLength(response.getData().length);
                try { socket.receive(response); } catch (SocketTimeoutException done) { break; }
                try { parseReply(response, found); } catch (Exception malformedReply) { /* Ignore unrelated UDP traffic. */ }
            }
        } catch (Exception unavailable) {
            // Continue with unicast VISCA even when Wi-Fi multicast is blocked.
        } finally {
            if (lock != null && lock.isHeld()) lock.release();
        }
        try {
            java.util.List<ViscaDiscovery.Camera> cameras=new java.util.ArrayList<>();
            try{cameras.addAll(udp.get());}catch(Exception ignored){}
            try{cameras.addAll(tcp.get());}catch(Exception ignored){}
            for (ViscaDiscovery.Camera camera : cameras) {
                found.put(camera.mode + ":" + camera.host + ":" + camera.port, new JSONObject().put("host", camera.host)
                    .put("port", camera.port).put("mode", camera.mode).put("localPort", 0));
            }
        } catch (Exception unavailable) {
            if (found.isEmpty()) throw unavailable;
        } finally {workers.shutdownNow();}
        java.util.concurrent.ExecutorService videoWorkers=java.util.concurrent.Executors.newFixedThreadPool(4);
        Map<String,java.util.concurrent.Future<String>> video=new LinkedHashMap<>();
        try{
            for(JSONObject camera:found.values()){
                String host=camera.getString("host");if(video.containsKey(host)||video.size()>=8)continue;
                String endpoint=camera.optString("endpoint","/onvif/device_service");
                int httpPort="onvif".equals(camera.optString("mode"))?camera.getInt("port"):80;
                video.put(host,videoWorkers.submit(()->NetworkVideo.find(host,endpoint,httpPort,camera.optBoolean("secure"),"","")));
            }
            for(JSONObject camera:found.values()){
                java.util.concurrent.Future<String> task=video.get(camera.getString("host"));
                if(task==null)continue;
                String stream=task.get();if(!stream.isEmpty())camera.put("streamUrl",stream);
            }
        }finally{videoWorkers.shutdownNow();}
        return new JSONObject().put("cameras", new JSONArray(found.values()));
    }

    private static void parseReply(DatagramPacket packet, Map<String, JSONObject> found) throws Exception {
        XmlPullParser parser = Xml.newPullParser();
        parser.setFeature(XmlPullParser.FEATURE_PROCESS_NAMESPACES, true);
        parser.setInput(new ByteArrayInputStream(packet.getData(), packet.getOffset(), packet.getLength()), "UTF-8");
        int matchDepth = -1;
        for (int event = parser.next(); event != XmlPullParser.END_DOCUMENT; event = parser.next()) {
            if (event == XmlPullParser.END_TAG && parser.getDepth() == matchDepth) matchDepth = -1;
            if (event != XmlPullParser.START_TAG || !DISCOVERY.equals(parser.getNamespace())) continue;
            if ("ProbeMatch".equals(parser.getName())) matchDepth = parser.getDepth();
            if (matchDepth < 0 || !"XAddrs".equals(parser.getName())) continue;
            String sender = packet.getAddress().getHostAddress();
            for (String value : parser.nextText().trim().split("\\s+")) {
                URI url;
                try { url = new URI(value); } catch (Exception invalidUri) { continue; }
                boolean secure = "https".equalsIgnoreCase(url.getScheme());
                String path = url.getRawPath();
                int port = url.getPort();
                if (!(secure || "http".equalsIgnoreCase(url.getScheme())) || !sender.equals(url.getHost())
                    || path == null || !path.matches("/[A-Za-z0-9_./-]{1,150}") || url.getRawUserInfo() != null
                    || url.getRawQuery() != null || url.getRawFragment() != null || port == 0 || port > 65535) continue;
                if (port < 0) port = secure ? 443 : 80;
                found.put(sender + ":" + port + path, new JSONObject().put("host", sender)
                    .put("port", port).put("mode", "onvif").put("endpoint", path).put("secure", secure));
            }
        }
    }
}

