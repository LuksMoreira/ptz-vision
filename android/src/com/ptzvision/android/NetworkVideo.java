package com.ptzvision.android;

import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.util.*;

/** Read-only ONVIF and RTSP discovery. Never returns credentials to the web UI. */
final class NetworkVideo {
    static String find(String host,String endpoint,int httpPort,boolean secure,String user,String password){
        long deadline=System.nanoTime()+8000000000L;
        try {
            String stream=new Onvif((secure?"https":"http")+"://"+host+":"+httpPort+endpoint,"",user,password).stream();
            URI uri=new URI(stream);
            if("rtsp".equalsIgnoreCase(uri.getScheme())&&host.equals(uri.getHost())){
                String clean="rtsp://"+host+(uri.getPort()<0?"":":"+uri.getPort())+(uri.getRawPath()==null?"":uri.getRawPath())+(uri.getRawQuery()==null?"":"?"+uri.getRawQuery());
                if(describe(clean,user,password))return clean;
            }
        } catch(Exception unavailable) { }
        for(int port:new int[]{554,8554}){
            // Probe the RTSP port before trying camera-specific paths.
            try(Socket socket=new Socket()){socket.connect(new InetSocketAddress(host,port),450);}catch(Exception closed){continue;}
            for(String path:new String[]{"/stream2","/stream1","/Streaming/Channels/102","/cam/realmonitor?channel=1&subtype=1","/live/av0","/h264/ch1/sub/av_stream","/live"}){
                if(System.nanoTime()>deadline)return "";
                String url="rtsp://"+host+":"+port+path;
                if(describe(url,user,password))return url;
            }
        }
        return "";
    }
    static boolean describe(String url,String user,String password){
        try {
            URI uri=new URI(url);String auth=null;
            for(int attempt=0;attempt<2;attempt++){
                try(Socket socket=new Socket()){
                    socket.connect(new InetSocketAddress(uri.getHost(),uri.getPort()<0?554:uri.getPort()),700);
                    socket.setSoTimeout(1000);
                    String request="DESCRIBE "+url+" RTSP/1.0\r\nCSeq: "+(attempt+1)+"\r\nAccept: application/sdp\r\nUser-Agent: PTZ-Vision\r\n"+(auth==null?"":"Authorization: "+auth+"\r\n")+"\r\n";
                    socket.getOutputStream().write(request.getBytes(StandardCharsets.UTF_8));
                    InputStream in=socket.getInputStream();ByteArrayOutputStream header=new ByteArrayOutputStream();int b,trailer=0;
                    while(header.size()<16384&&(b=in.read())!=-1){header.write(b);trailer=(trailer<<8)|b;if(trailer==0x0d0a0d0a)break;}
                    String[] lines=new String(header.toByteArray(),StandardCharsets.UTF_8).split("\r\n");
                    if(lines.length==0)return false;Map<String,String> fields=new HashMap<>();
                    for(String line:lines){int colon=line.indexOf(':');if(colon>0)fields.put(line.substring(0,colon).trim().toLowerCase(Locale.ROOT),line.substring(colon+1).trim());}
                    if(lines[0].matches("RTSP/1\\.0 401.*")&&attempt==0&&!user.isEmpty()){
                        auth=new CameraHttp(user,password).authorization(fields.get("www-authenticate"),"DESCRIBE",url);continue;
                    }
                    if(!lines[0].matches("RTSP/1\\.0 200.*"))return false;
                    int size=Integer.parseInt(fields.getOrDefault("content-length","0"));if(size<1||size>65536)return false;
                    byte[] body=new byte[size];int pos=0,n;while(pos<size&&(n=in.read(body,pos,size-pos))>0)pos+=n;
                    String sdp=new String(body,0,pos,StandardCharsets.UTF_8);
                    return pos==size&&sdp.matches("(?s).*m=video[ \\t].*")&&java.util.regex.Pattern.compile("(?im)^a=rtpmap:[0-9]+\\s+H264/").matcher(sdp).find();
                }
            }
        }catch(Exception unavailable){ }
        return false;
    }
}
