package com.ptzvision.android;

import java.io.*;
import java.net.*;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicReference;
import java.security.MessageDigest;
import com.sun.net.httpserver.*;

public final class NetworkTests {
    static void check(boolean ok,String label){if(!ok)throw new AssertionError(label);}
    static byte[] read(InputStream in)throws Exception{ByteArrayOutputStream b=new ByteArrayOutputStream();int x;while((x=in.read())!=-1){b.write(x);if(x==255)break;}return b.toByteArray();}
    static byte[] reply={ (byte)0x90,0x50,1,2,3,4,5,6,7,8,(byte)255 };
    static void tcp()throws Exception{
        try(ServerSocket server=new ServerSocket(0)){
            AtomicReference<Throwable> error=new AtomicReference<>();
            Thread t=new Thread(()->{try(Socket s=server.accept()){
                check(Arrays.equals(read(s.getInputStream()),Visca.frame(9,6,0x12)),"TCP inquiry packet");
                s.getOutputStream().write(new byte[]{(byte)0x90,0x41,(byte)255});
                s.getOutputStream().write(reply,0,4);s.getOutputStream().flush();Thread.sleep(10);s.getOutputStream().write(reply,4,reply.length-4);
            }catch(Throwable e){error.set(e);}});t.start();
            check(Arrays.equals(new Visca("127.0.0.1",server.getLocalPort(),"visca-tcp",0).send(true,9,6,0x12),reply),"TCP skips ACK and reassembles split completion");
            t.join();if(error.get()!=null)throw new AssertionError(error.get());
        }
        try(ServerSocket server=new ServerSocket(0)){
            Thread t=new Thread(()->{try(Socket s=server.accept()){read(s.getInputStream());s.getOutputStream().write(new byte[]{(byte)0x90,0x60,2,(byte)255});}catch(Exception e){throw new RuntimeException(e);}});t.start();
            boolean rejected=false;try{new Visca("127.0.0.1",server.getLocalPort(),"visca-tcp",0).send(false,1,6,1,5,5,3,3);}catch(IOException expected){rejected=expected.getMessage().contains("recusou");}check(rejected,"VISCA error reaches caller");t.join();
        }
        System.out.println("PASS TCP: framing, partial replies, ACK filtering, camera errors");
    }
    static void udp(boolean sony)throws Exception{
        try(DatagramSocket server=new DatagramSocket(0)){
            server.setSoTimeout(2500);AtomicReference<Throwable> error=new AtomicReference<>();
            Thread t=new Thread(()->{try{
                for(int i=0;i<(sony?3:2);i++){
                    byte[] b=new byte[256];DatagramPacket p=new DatagramPacket(b,b.length);server.receive(p);
                    byte[] out;
                    if(sony&&i==0){check(ByteBuffer.wrap(b).getShort()==0x200&&b[8]==1,"Sony reset frame");out=ByteBuffer.allocate(9).putShort((short)0x201).putShort((short)1).putInt(0).put((byte)1).array();}
                    else{
                        int offset=sony?8:0;
                        check((b[offset]&255)==0x81&&(b[p.getLength()-1]&255)==255,"UDP VISCA frame");
                        if(sony){check(ByteBuffer.wrap(b,0,2).getShort()==0x100,"Sony command type");int sequence=ByteBuffer.wrap(b,4,4).getInt();check(sequence==i-1,"Sony sequence increments");out=ByteBuffer.allocate(11).putShort((short)0x111).putShort((short)3).putInt(sequence).put(new byte[]{(byte)0x90,0x41,(byte)255}).array();}
                        else out=new byte[]{(byte)0x90,0x41,(byte)255};
                    }
                    server.send(new DatagramPacket(out,out.length,p.getAddress(),p.getPort()));
                }
            }catch(Throwable e){error.set(e);}});t.start();
            Visca v=new Visca("127.0.0.1",server.getLocalPort(),sony?"visca-sony":"visca-udp",0);
            v.send(false,Motion.pan(-1,0.5));v.send(false,Motion.pan(0,0));t.join();if(error.get()!=null)throw new AssertionError(error.get());
        }
        System.out.println("PASS "+(sony?"Sony UDP: handshake, sequence, move and stop":"UDP: move and stop"));
    }
    static void response(HttpExchange x,int code,String body)throws IOException{byte[] b=body.getBytes(StandardCharsets.UTF_8);x.sendResponseHeaders(code,b.length);try(OutputStream out=x.getResponseBody()){out.write(b);}}
    static String envelope(String body){return "<s:Envelope xmlns:s='http://www.w3.org/2003/05/soap-envelope' xmlns:t='http://www.onvif.org/ver10/schema' xmlns:p='http://www.onvif.org/ver20/ptz/wsdl'><s:Body>"+body+"</s:Body></s:Envelope>";}
    static void onvif()throws Exception{
        HttpServer server=HttpServer.create(new InetSocketAddress("127.0.0.1",0),0);
        String base="http://127.0.0.1:"+server.getAddress().getPort();List<String> calls=Collections.synchronizedList(new ArrayList<>());
        AtomicReference<Throwable> error=new AtomicReference<>();
        server.createContext("/",x->{try{
            String body=new String(x.getRequestBody().readAllBytes(),StandardCharsets.UTF_8);String action=x.getRequestHeaders().getFirst("SOAPAction");
            check(body.contains("PasswordDigest")&&body.contains("UsernameToken"),"WS-Security header");
            String command=action.substring(action.lastIndexOf('/')+1).replace("\"","");calls.add(command);
            String result;
            switch(command){
                case "GetCapabilities":result="<t:Capabilities><t:Media><t:XAddr>"+base+"/media</t:XAddr></t:Media><t:PTZ><t:XAddr>"+base+"/ptz</t:XAddr></t:PTZ></t:Capabilities>";break;
                case "GetProfiles":result="<t:Profiles token='profile&amp;1'><t:PTZConfiguration token='ptz'/></t:Profiles>";break;
                case "GetStatus":result="<p:GetStatusResponse><t:Position><t:PanTilt x='0.2' y='-0.3'/><t:Zoom x='0.4'/></t:Position></p:GetStatusResponse>";break;
                case "ContinuousMove":check(body.contains("PT1.5S")&&body.contains("x='-0.5'"),"ONVIF bounded velocity");result="<p:ContinuousMoveResponse/>";break;
                case "AbsoluteMove":check(body.contains("y='-0.3'"),"ONVIF absolute recall");result="<p:AbsoluteMoveResponse/>";break;
                case "Stop":check(body.contains("<p:PanTilt>true</p:PanTilt>")&&body.contains("<p:Zoom>true</p:Zoom>"),"ONVIF full stop");result="<p:StopResponse/>";break;
                case "GetStreamUri":result="<t:Uri>rtsp://127.0.0.1/live</t:Uri>";break;
                default:throw new AssertionError(command);
            }
            response(x,200,envelope(result));
        }catch(Throwable e){error.set(e);response(x,500,"test failed");}});server.start();
        try{Onvif v=new Onvif(base+"/device","","operator","secret");double[] pos=v.position();check(pos[0]==0.2&&pos[1]==-0.3&&pos[2]==0.4,"ONVIF position");v.move("pan","left",9);v.vector(-0.5,0.25,0.6);v.vector(0,0,0);v.stop();v.recall(pos);check(v.stream().equals("rtsp://127.0.0.1/live"),"RTSP query");check(Collections.frequency(calls,"GetCapabilities")==1,"ONVIF session reused");check(Collections.frequency(calls,"ContinuousMove")==2,"ONVIF combined vector move");if(error.get()!=null)throw new AssertionError(error.get());}
        finally{server.stop(0);}
        System.out.println("PASS ONVIF: discovery, profile, WS-Security, status, move, stop, recall, RTSP");
    }
    static String md5(String s)throws Exception{byte[] b=MessageDigest.getInstance("MD5").digest(s.getBytes(StandardCharsets.UTF_8));StringBuilder out=new StringBuilder();for(byte x:b)out.append(String.format("%02x",x&255));return out.toString();}
    static void digest()throws Exception{
        HttpServer server=HttpServer.create(new InetSocketAddress("127.0.0.1",0),0);AtomicReference<Throwable> error=new AtomicReference<>();
        server.createContext("/cgi",x->{try{
            String auth=x.getRequestHeaders().getFirst("Authorization");
            if(auth==null){x.getResponseHeaders().set("WWW-Authenticate","Digest realm=\"camera\", nonce=\"test-nonce\", qop=\"auth\", algorithm=MD5");response(x,401,"Unauthorized");return;}
            Map<String,String> f=new HashMap<>();java.util.regex.Matcher m=java.util.regex.Pattern.compile("(\\w+)=(?:\"([^\"]*)\"|([^,\\s]+))").matcher(auth.substring(7));while(m.find())f.put(m.group(1),m.group(2)!=null?m.group(2):m.group(3));
            String expected=md5(md5("operator:camera:secret")+":test-nonce:00000001:"+f.get("cnonce")+":auth:"+md5("GET:/cgi?get_aimode"));check(expected.equals(f.get("response")),"HTTP Digest response");response(x,200,"get_aimode=Off");
        }catch(Throwable e){error.set(e);response(x,500,"failed");}});server.start();
        try{check(new CameraHttp("operator","secret").request("http://127.0.0.1:"+server.getAddress().getPort()+"/cgi?get_aimode",null,null).equals("get_aimode=Off"),"Digest retry");if(error.get()!=null)throw new AssertionError(error.get());}finally{server.stop(0);}
        System.out.println("PASS HTTP Digest: challenge, RFC response, authenticated retry");
    }
    static void motion(){
        check(Arrays.equals(Motion.pan(-1,0.5),new int[]{1,6,1,18,9,1,1}),"Diagonal pan/tilt and independent speed");
        check(Arrays.equals(Motion.pan(0,0),new int[]{1,6,1,1,1,3,3}),"Centered pan stops both directions");
        check(Arrays.equals(Motion.zoom(1),new int[]{1,4,7,0x27}),"Zoom in max speed");
        check(Arrays.equals(Motion.zoom(-1),new int[]{1,4,7,0x37}),"Zoom out max speed");
        check(Arrays.equals(Motion.zoom(0),new int[]{1,4,7,0}),"Spring centered zoom stops");
        for(String bad:new String[]{"NaN","Infinity","-1.01","1.01"}){boolean rejected=false;try{Motion.value(bad);}catch(IllegalArgumentException e){rejected=true;}check(rejected,"Reject invalid joystick value "+bad);}
        System.out.println("PASS joystick: diagonal movement, independent speeds, zoom reversal, center stop, validation");
    }
    public static void main(String[] args)throws Exception{motion();tcp();udp(false);udp(true);onvif();digest();System.out.println("All network tests passed.");}
}
