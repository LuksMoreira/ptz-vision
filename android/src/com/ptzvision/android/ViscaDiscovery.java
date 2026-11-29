package com.ptzvision.android;

import java.net.*;
import java.util.*;

/** Read-only position inquiries on local IPv4 networks; never moves a camera. */
final class ViscaDiscovery {
    static final class Camera {
        final String host, mode; final int port;
        Camera(String h,int p,String m){host=h;port=p;mode=m;}
    }
    static boolean position(byte[] bytes,int offset,int length){
        if(length==19){
            if(bytes[offset]!=1||bytes[offset+1]!=0x11||bytes[offset+2]!=0||bytes[offset+3]!=11)return false;
            offset+=8;length-=8;
        }
        if(length!=11||(bytes[offset]&255)!=0x90||bytes[offset+1]!=0x50||(bytes[offset+10]&255)!=255)return false;
        for(int i=2;i<10;i++)if((bytes[offset+i]&255)>15)return false;
        return true;
    }
    private static Set<String> networks() throws Exception {
        Set<String> networks=new LinkedHashSet<>();
        Enumeration<NetworkInterface> interfaces=NetworkInterface.getNetworkInterfaces();
        while(interfaces!=null&&interfaces.hasMoreElements()){
            NetworkInterface nic=interfaces.nextElement();if(!nic.isUp()||nic.isLoopback())continue;
            Enumeration<InetAddress> addresses=nic.getInetAddresses();
            while(addresses.hasMoreElements()){
                InetAddress address=addresses.nextElement();
                if(address instanceof Inet4Address&&address.isSiteLocalAddress()&&networks.size()<4){
                    String host=address.getHostAddress();networks.add(host.substring(0,host.lastIndexOf('.')+1));
                }
            }
        }
        return networks;
    }
    static List<Camera> scan() throws Exception {
        Set<String> networks=networks();
        Map<String,Camera> found=new LinkedHashMap<>();Set<String> queried=new HashSet<>();
        byte[] raw={(byte)0x81,9,6,0x12,(byte)255};
        byte[] sony={1,0x10,0,5,0,0,0,0,(byte)0x81,9,6,0x12,(byte)255};
        try(DatagramSocket socket=new DatagramSocket()){
            socket.setReceiveBufferSize(262144);
            int count=0;
            for(String prefix:networks)for(int i=1;i<255;i++){
                String host=prefix+i;queried.add(host);InetAddress address=InetAddress.getByName(host);
                socket.send(new DatagramPacket(raw,raw.length,address,1259));
                socket.send(new DatagramPacket(sony,sony.length,address,52381));
                if(++count%24==0)Thread.sleep(15);
            }
            long end=System.nanoTime()+2000000000L;
            while(System.nanoTime()<end){
                socket.setSoTimeout(Math.max(1,(int)((end-System.nanoTime())/1000000)));
                DatagramPacket packet=new DatagramPacket(new byte[256],256);
                try{socket.receive(packet);}catch(SocketTimeoutException done){break;}
                String host=packet.getAddress().getHostAddress();int port=packet.getPort();
                if(!queried.contains(host)||(port!=1259&&port!=52381)||!position(packet.getData(),packet.getOffset(),packet.getLength()))continue;
                found.put(host+":"+port,new Camera(host,port,port==52381?"visca-sony":"visca-udp"));
            }
        }
        return new ArrayList<>(found.values());
    }
    static List<Camera> scanTcp() throws Exception {
        java.util.concurrent.ExecutorService pool=java.util.concurrent.Executors.newFixedThreadPool(32);
        List<java.util.concurrent.Future<Camera>> pending=new ArrayList<>();List<Camera> found=new ArrayList<>();
        try{
            for(String prefix:networks())for(int i=1;i<255;i++)for(int port:new int[]{5678,1259}){
                final String host=prefix+i;final int targetPort=port;
                pending.add(pool.submit(()->{
                    try(Socket socket=new Socket()){
                        socket.connect(new InetSocketAddress(host,targetPort),180);socket.setSoTimeout(400);
                        socket.getOutputStream().write(new byte[]{(byte)0x81,9,6,0x12,(byte)255});
                        java.io.ByteArrayOutputStream frame=new java.io.ByteArrayOutputStream();int b;
                        long deadline=System.nanoTime()+800000000L;
                        while(System.nanoTime()<deadline&&frame.size()<64&&(b=socket.getInputStream().read())!=-1){
                            frame.write(b);if(b==255){byte[] bytes=frame.toByteArray();if(position(bytes,0,bytes.length))return new Camera(host,targetPort,"visca-tcp");frame.reset();}
                        }
                    }catch(Exception unavailable){}
                    return null;
                }));
            }
            for(java.util.concurrent.Future<Camera> result:pending){Camera camera=result.get();if(camera!=null)found.add(camera);}
        }finally{pool.shutdownNow();}
        return found;
    }
}
