package com.ptzvision.android;
import java.net.*;
import java.io.*;
import java.nio.charset.StandardCharsets;
public class NetworkVideoTests {
 public static void main(String[] args)throws Exception{
  try(ServerSocket server=new ServerSocket(0)){
   Thread peer=new Thread(()->{try(Socket socket=server.accept()){
    BufferedReader reader=new BufferedReader(new InputStreamReader(socket.getInputStream(),StandardCharsets.UTF_8));
    String first=reader.readLine();if(first==null||!first.startsWith("DESCRIBE "))throw new AssertionError("read-only describe");
    for(String line;(line=reader.readLine())!=null&&!line.isEmpty();){}
    byte[] sdp="v=0\r\nm=video 0 RTP/AVP 96\r\na=rtpmap:96 H264/90000\r\n".getBytes(StandardCharsets.UTF_8);
    socket.getOutputStream().write(("RTSP/1.0 200 OK\r\nContent-Type: application/sdp\r\nContent-Length: "+sdp.length+"\r\n\r\n").getBytes(StandardCharsets.UTF_8));socket.getOutputStream().write(sdp);
   }catch(Exception e){throw new RuntimeException(e);}});peer.start();
   if(!NetworkVideo.describe("rtsp://127.0.0.1:"+server.getLocalPort()+"/stream2","",""))throw new AssertionError("SDP video discovery");peer.join();
  }
  if(args.length>0){
   String url=NetworkVideo.find(args[0],"/onvif/device_service",80,false,"","");
   if(url.isEmpty())throw new AssertionError("real camera video not found");System.out.println("Detected video: "+url);
   for(ViscaDiscovery.Camera camera:ViscaDiscovery.scanTcp())System.out.println("Detected control: "+camera.host+":"+camera.port+" "+camera.mode);
  }
  System.out.println("PASS automatic RTSP video discovery");
 }
}
